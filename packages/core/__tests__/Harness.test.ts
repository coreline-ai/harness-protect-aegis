import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { Harness, createHarness } from '../src/Harness.js'
import type { HarnessConfig, HarnessSettingsFile } from '../src/types.js'

// Helper: create a temp dir with a settings JSON file
function createTempSettings(settings: HarnessSettingsFile): { dir: string; filePath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-core-'))
  const filePath = path.join(dir, 'settings.json')
  fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf-8')
  return { dir, filePath }
}

function cleanup(dir: string) {
  fs.rmSync(dir, { recursive: true, force: true })
}

describe('Harness', () => {
  let tmpDir: string | null = null

  afterEach(() => {
    if (tmpDir) {
      cleanup(tmpDir)
      tmpDir = null
    }
  })

  // TC-4.1: deny rule → execute → { allowed: false, behavior: "deny" }
  it('TC-4.1: deny rule blocks execution', async () => {
    const harness = new Harness({
      permissionRules: [
        { action: 'Bash', pattern: 'rm -rf *', behavior: 'deny' },
      ],
    })
    await harness.init()

    const result = await harness.execute('Bash', 'rm -rf /')
    expect(result.allowed).toBe(false)
    if (!result.allowed) {
      expect(result.behavior).toBe('deny')
    }

    await harness.destroy()
  })

  // TC-4.2: allow rule + no hooks → execute → { allowed: true }
  it('TC-4.2: allow rule with no hooks passes', async () => {
    const harness = new Harness({
      permissionRules: [
        { action: 'Bash', pattern: 'git *', behavior: 'allow' },
      ],
    })
    await harness.init()

    const result = await harness.execute('Bash', 'git status')
    expect(result.allowed).toBe(true)

    await harness.destroy()
  })

  // TC-4.3: allow rule + PreAction hook blocking → execute → blocked
  it('TC-4.3: allow rule with blocking PreAction hook blocks execution', async () => {
    const harness = new Harness({
      permissionRules: [
        { action: 'Deploy', behavior: 'allow' },
      ],
      hookConfigs: [
        {
          type: 'command',
          event: 'PreAction',
          matcher: 'Deploy',
          command: 'echo "health check failed" >&2; exit 2',
        },
      ],
    })
    await harness.init()

    const result = await harness.execute('Deploy', 'production')
    expect(result.allowed).toBe(false)
    if (!result.allowed) {
      expect(result.behavior).toBe('blocked')
      expect(result.reason).toContain('health check failed')
    }

    await harness.destroy()
  })

  // TC-4.4: allow rule + PreAction hook passes → allowed + PostAction runs
  it('TC-4.4: allow rule with passing PreAction hook allows, PostAction runs', async () => {
    let postActionRan = false

    const harness = new Harness({
      permissionRules: [
        { action: 'Bash', pattern: 'git *', behavior: 'allow' },
      ],
      hookConfigs: [
        {
          type: 'command',
          event: 'PreAction',
          matcher: 'Bash',
          command: 'echo "pre-check ok"',
        },
        {
          type: 'function',
          event: 'PostAction',
          matcher: 'Bash',
          callback: () => { postActionRan = true },
        },
      ],
    })
    await harness.init()

    const result = await harness.execute('Bash', 'git status')
    expect(result.allowed).toBe(true)

    // Run post-execute
    await harness.postExecute('Bash', 'git status', { success: true })
    expect(postActionRan).toBe(true)

    await harness.destroy()
  })

  // TC-4.5: ask rule → execute → { allowed: false, behavior: "ask" }
  it('TC-4.5: ask rule returns ask decision', async () => {
    const harness = new Harness({
      permissionRules: [
        { action: 'Bash', pattern: 'git push *', behavior: 'ask' },
      ],
    })
    await harness.init()

    const result = await harness.execute('Bash', 'git push origin main')
    expect(result.allowed).toBe(false)
    if (!result.allowed) {
      expect(result.behavior).toBe('ask')
    }

    await harness.destroy()
  })

  // TC-4.6: no rules (passthrough) → execute → { allowed: true }
  it('TC-4.6: no rules → passthrough → allowed', async () => {
    const harness = new Harness()
    await harness.init()

    const result = await harness.execute('Deploy', 'staging')
    expect(result.allowed).toBe(true)

    await harness.destroy()
  })

  // TC-4.7: init() → Setup hook executed
  it('TC-4.7: init triggers Setup hooks', async () => {
    let setupRan = false

    const harness = new Harness({
      hookConfigs: [
        {
          type: 'function',
          event: 'Setup',
          callback: () => { setupRan = true },
        },
      ],
    })
    await harness.init()
    expect(setupRan).toBe(true)

    await harness.destroy()
  })

  // TC-4.8: destroy() → SessionEnd hook executed
  it('TC-4.8: destroy triggers SessionEnd hooks', async () => {
    let endRan = false

    const harness = new Harness({
      hookConfigs: [
        {
          type: 'function',
          event: 'SessionEnd',
          callback: () => { endRan = true },
        },
      ],
    })
    await harness.init()
    expect(endRan).toBe(false)

    await harness.destroy()
    expect(endRan).toBe(true)
  })

  // TC-4.9: settings.json loads permissions + hooks automatically
  it('TC-4.9: loads permissions and hooks from settings.json', async () => {
    const { dir, filePath } = createTempSettings({
      permissions: {
        deny: ['Bash(rm -rf *)'],
        allow: ['Bash(git *)'],
      },
      hooks: {
        PreAction: [
          {
            matcher: 'Deploy',
            hooks: [
              { type: 'command', command: 'echo "deploy check" >&2; exit 2' },
            ],
          },
        ],
      },
    })
    tmpDir = dir

    const harness = createHarness(filePath)
    await harness.init()

    // Permission deny from settings
    const r1 = await harness.execute('Bash', 'rm -rf /')
    expect(r1.allowed).toBe(false)
    if (!r1.allowed) expect(r1.behavior).toBe('deny')

    // Permission allow from settings
    const r2 = await harness.execute('Bash', 'git status')
    expect(r2.allowed).toBe(true)

    // Hook blocking from settings
    const r3 = await harness.execute('Deploy', 'production')
    expect(r3.allowed).toBe(false)
    if (!r3.allowed) expect(r3.behavior).toBe('blocked')

    await harness.destroy()
  })

  // TC-4.E1: no settings file → defaults (everything allowed)
  it('TC-4.E1: missing settings file → defaults to allow-all', async () => {
    const harness = createHarness('/nonexistent/path/settings.json')
    await harness.init()

    const result = await harness.execute('Bash', 'anything')
    expect(result.allowed).toBe(true)

    await harness.destroy()
  })

  // TC-4.E2: invalid settings.json → error logged, defaults to allow-all
  it('TC-4.E2: invalid JSON settings → falls back to defaults', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-core-bad-'))
    tmpDir = dir
    const filePath = path.join(dir, 'settings.json')
    fs.writeFileSync(filePath, '{ invalid json }}}', 'utf-8')

    const harness = createHarness(filePath)
    await harness.init()

    const result = await harness.execute('Bash', 'anything')
    expect(result.allowed).toBe(true)

    await harness.destroy()
  })

  // Direct module access
  it('provides direct access to gate and engine', async () => {
    const harness = new Harness()
    await harness.init()

    expect(harness.getGate()).toBeDefined()
    expect(harness.getEngine()).toBeDefined()
    expect(harness.getSettings()).toBeNull() // no settings loader

    await harness.destroy()
  })

  // deny > allow priority through settings
  it('deny wins over allow in settings-loaded rules', async () => {
    const { dir, filePath } = createTempSettings({
      permissions: {
        allow: ['Bash(*)'],
        deny: ['Bash(rm *)'],
      },
    })
    tmpDir = dir

    const harness = createHarness(filePath)
    await harness.init()

    const r1 = await harness.execute('Bash', 'echo hello')
    expect(r1.allowed).toBe(true)

    const r2 = await harness.execute('Bash', 'rm -rf /')
    expect(r2.allowed).toBe(false)
    if (!r2.allowed) expect(r2.behavior).toBe('deny')

    await harness.destroy()
  })
})
