import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { SettingsLoader } from '../src/SettingsLoader.js'
import type { SettingsLayer } from '../src/types.js'

let tmpDir: string

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-loader-test-'))
})

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

function writeJson(name: string, data: unknown): string {
  const filePath = path.join(tmpDir, name)
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf-8')
  return filePath
}

function filePath(name: string): string {
  return path.join(tmpDir, name)
}

describe('SettingsLoader', () => {
  // TC-2.1: Single layer load
  it('loads a single layer', () => {
    const userPath = writeJson('user.json', { theme: 'dark' })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.merged).toEqual({ theme: 'dark' })
    expect(result.errors).toEqual([])
    expect(result.perSource.get('user')).toEqual({ theme: 'dark' })
  })

  // TC-2.2: 2 layers merge
  it('merges two layers by priority', () => {
    const userPath = writeJson('user.json', { a: 1, b: 2 })
    const projectPath = writeJson('project.json', { b: 3, c: 4 })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
      { name: 'project', path: projectPath, priority: 30 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.merged).toEqual({ a: 1, b: 3, c: 4 })
  })

  // TC-2.3: 3 layers override
  it('overrides with three layers by priority', () => {
    const userPath = writeJson('user.json', { mode: 'dev' })
    const projectPath = writeJson('project.json', { mode: 'staging' })
    const managedPath = writeJson('managed.json', { mode: 'prod' })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
      { name: 'project', path: projectPath, priority: 30 },
      { name: 'managed', path: managedPath, priority: 100 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.merged).toEqual({ mode: 'prod' })
  })

  // TC-2.4: Arrays replace (not concatenated)
  it('replaces arrays instead of concatenating', () => {
    const userPath = writeJson('user.json', { allow: ['a'] })
    const projectPath = writeJson('project.json', { allow: ['b'] })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
      { name: 'project', path: projectPath, priority: 30 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.merged).toEqual({ allow: ['b'] })
  })

  // TC-2.5: Deep object merge
  it('deep merges nested objects', () => {
    const userPath = writeJson('user.json', { hooks: { pre: [1] } })
    const projectPath = writeJson('project.json', { hooks: { post: [2] } })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
      { name: 'project', path: projectPath, priority: 30 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.merged).toEqual({ hooks: { pre: [1], post: [2] } })
  })

  // TC-2.6: getForSource
  it('returns only the specified layer with getForSource', () => {
    const userPath = writeJson('user.json', { theme: 'dark' })
    const projectPath = writeJson('project.json', { theme: 'light' })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
      { name: 'project', path: projectPath, priority: 30 },
    ]

    const loader = new SettingsLoader(layers)
    const userSettings = loader.getForSource('user')

    expect(userSettings).toEqual({ theme: 'dark' })
  })

  // TC-2.E1: File not found — skip, no error
  it('skips missing files without error', () => {
    const missingPath = filePath('nonexistent.json')
    const existingPath = writeJson('existing.json', { a: 1 })
    const layers: SettingsLayer[] = [
      { name: 'missing', path: missingPath, priority: 10 },
      { name: 'existing', path: existingPath, priority: 20 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.errors).toEqual([])
    expect(result.perSource.get('missing')).toBeNull()
    expect(result.merged).toEqual({ a: 1 })
  })

  // TC-2.E2: Invalid JSON — error collected, layer null
  it('collects error for invalid JSON', () => {
    const badPath = path.join(tmpDir, 'bad.json')
    fs.writeFileSync(badPath, '{ not valid json }', 'utf-8')
    const layers: SettingsLayer[] = [
      { name: 'bad', path: badPath, priority: 10 },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0].layer).toBe('bad')
    expect(result.errors[0].message).toMatch(/Invalid JSON/)
    expect(result.perSource.get('bad')).toBeNull()
  })

  // TC-2.E3: Zod validation failure — error collected, layer null
  it('collects error for Zod validation failure', () => {
    const schema = z.object({ theme: z.string() })
    const badDataPath = writeJson('invalid-schema.json', { theme: 123 })
    const layers: SettingsLayer[] = [
      { name: 'validated', path: badDataPath, priority: 10, schema },
    ]

    const loader = new SettingsLoader(layers)
    const result = loader.load()

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0].layer).toBe('validated')
    expect(result.errors[0].message).toMatch(/Validation failed/)
    expect(result.errors[0].zodError).toBeDefined()
    expect(result.perSource.get('validated')).toBeNull()
  })

  // update() tests
  it('updates a writable layer', () => {
    const userPath = writeJson('user.json', { theme: 'dark', lang: 'en' })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
    ]

    const loader = new SettingsLoader(layers)
    loader.update('user', { theme: 'light' } as Record<string, unknown>)

    const raw = JSON.parse(fs.readFileSync(userPath, 'utf-8'))
    expect(raw).toEqual({ theme: 'light', lang: 'en' })
  })

  it('refuses to update a readonly layer', () => {
    const managedPath = writeJson('managed.json', { mode: 'prod' })
    const layers: SettingsLayer[] = [
      { name: 'managed', path: managedPath, priority: 100, readonly: true },
    ]

    const loader = new SettingsLoader(layers)
    expect(() => loader.update('managed', { mode: 'dev' } as Record<string, unknown>)).toThrow(/readonly/)
  })

  // invalidateCache()
  it('invalidates cache and re-reads from disk', () => {
    const userPath = writeJson('user.json', { theme: 'dark' })
    const layers: SettingsLayer[] = [
      { name: 'user', path: userPath, priority: 10 },
    ]

    const loader = new SettingsLoader(layers)
    const result1 = loader.load()
    expect(result1.merged).toEqual({ theme: 'dark' })

    // Change file on disk
    fs.writeFileSync(userPath, JSON.stringify({ theme: 'light' }), 'utf-8')

    // Without invalidation, still returns cached
    const result2 = loader.load()
    expect(result2.merged).toEqual({ theme: 'dark' })

    // After invalidation, re-reads
    loader.invalidateCache()
    const result3 = loader.load()
    expect(result3.merged).toEqual({ theme: 'light' })
  })
})
