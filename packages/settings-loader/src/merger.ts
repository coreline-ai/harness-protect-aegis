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

export function mergeSettings<T = Record<string, unknown>>(
  layers: Array<{ name: string; priority: number; settings: T | null }>,
): T {
  const sorted = [...layers].sort((a, b) => a.priority - b.priority)

  let merged: Record<string, unknown> = {}

  for (const layer of sorted) {
    if (layer.settings === null) continue
    if (isPlainObject(layer.settings)) {
      merged = deepMerge(merged, layer.settings as Record<string, unknown>)
    }
  }

  return merged as T
}
