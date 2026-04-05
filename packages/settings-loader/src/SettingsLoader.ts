import fs from 'node:fs'
import type { SettingsLayer, SettingsResult, ValidationError } from './types.js'
import { parseSettingsFile } from './parser.js'
import { mergeSettings } from './merger.js'
import { watchSettings, type Disposable } from './watcher.js'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...target }
  for (const key of Object.keys(source)) {
    const targetVal = target[key]
    const sourceVal = source[key]
    if (isPlainObject(targetVal) && isPlainObject(sourceVal)) {
      result[key] = deepMerge(targetVal, sourceVal)
    } else {
      result[key] = sourceVal
    }
  }
  return result
}

export class SettingsLoader<T = Record<string, unknown>> {
  private layers: SettingsLayer[]
  private cache: Map<string, { settings: T | null; errors: ValidationError[] }>

  constructor(layers: SettingsLayer[]) {
    this.layers = layers
    this.cache = new Map()
  }

  load(): SettingsResult<T> {
    const allErrors: ValidationError[] = []
    const perSource = new Map<string, T | null>()
    const layersForMerge: Array<{ name: string; priority: number; settings: T | null }> = []

    for (const layer of this.layers) {
      let cached = this.cache.get(layer.name)
      if (!cached) {
        const result = parseSettingsFile<T>(layer.path, layer.name, layer.schema)
        cached = { settings: result.settings, errors: result.errors }
        this.cache.set(layer.name, cached)
      }

      perSource.set(layer.name, cached.settings)
      allErrors.push(...cached.errors)
      layersForMerge.push({ name: layer.name, priority: layer.priority, settings: cached.settings })
    }

    const merged = mergeSettings<T>(layersForMerge)

    return { merged, perSource, errors: allErrors }
  }

  getForSource(name: string): T | null {
    const cached = this.cache.get(name)
    if (cached) return cached.settings

    const layer = this.layers.find((l) => l.name === name)
    if (!layer) return null

    const result = parseSettingsFile<T>(layer.path, layer.name, layer.schema)
    this.cache.set(layer.name, { settings: result.settings, errors: result.errors })
    return result.settings
  }

  update(name: string, patch: Partial<T>): void {
    const layer = this.layers.find((l) => l.name === name)
    if (!layer) {
      throw new Error(`Layer "${name}" not found`)
    }
    if (layer.readonly) {
      throw new Error(`Layer "${name}" is readonly`)
    }

    let current: Record<string, unknown> = {}
    try {
      const raw = fs.readFileSync(layer.path, 'utf-8')
      current = JSON.parse(raw) as Record<string, unknown>
    } catch {
      // File doesn't exist or invalid JSON — start fresh
    }

    const merged = deepMerge(current, patch as Record<string, unknown>)
    fs.writeFileSync(layer.path, JSON.stringify(merged, null, 2), 'utf-8')

    // Invalidate cache for this layer
    this.cache.delete(name)
  }

  invalidateCache(): void {
    this.cache.clear()
  }

  watch(onChange: (result: SettingsResult<T>) => void): Disposable {
    const paths = this.layers.map((l) => l.path)
    return watchSettings(paths, () => {
      this.invalidateCache()
      const result = this.load()
      onChange(result)
    })
  }
}
