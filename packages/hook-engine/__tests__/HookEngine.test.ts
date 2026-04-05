import { describe, it, expect } from 'vitest'
import { HookEngine } from '../src/HookEngine.js'
import type { HookInput, HookResult } from '../src/types.js'

/** Collect all results from an async generator into an array. */
async function collect(gen: AsyncGenerator<HookResult>): Promise<HookResult[]> {
  const results: HookResult[] = []
  for await (const r of gen) {
    results.push(r)
  }
  return results
}

describe('HookEngine', () => {
  // TC-3.1: command hook echo "ok"
  it('TC-3.1: command hook echo "ok" returns exitCode 0, stdout "ok", blocking false', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: 'echo "ok"',
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].exitCode).toBe(0)
    expect(results[0].stdout).toContain('ok')
    expect(results[0].blocking).toBe(false)
  })

  // TC-3.2: command hook exit 2 → blocking true
  it('TC-3.2: command hook exit 2 returns exitCode 2, blocking true', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: 'exit 2',
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].exitCode).toBe(2)
    expect(results[0].blocking).toBe(true)
  })

  // TC-3.3: command hook exit 1 → blocking false
  it('TC-3.3: command hook exit 1 returns exitCode 1, blocking false', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: 'exit 1',
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].exitCode).toBe(1)
    expect(results[0].blocking).toBe(false)
  })

  // TC-3.4: function hook sync
  it('TC-3.4: function hook returns response with message', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => ({ message: 'hi' }),
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].response).toEqual({ message: 'hi' })
    expect(results[0].message).toBe('hi')
  })

  // TC-3.5: async function hook
  it('TC-3.5: async function hook returns response.data === 42', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: async () => ({ data: 42 }),
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect((results[0].response as { data: number }).data).toBe(42)
  })

  // TC-3.6: matcher "Deploy" → only Deploy-matched hooks execute
  it('TC-3.6: matcher "Deploy" only runs for Deploy action', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      matcher: 'Deploy',
      callback: () => ({ matched: true }),
    })
    engine.register({
      type: 'function',
      event: 'PreAction',
      matcher: 'Build',
      callback: () => ({ matched: false }),
    })

    const input: HookInput = { event: 'PreAction', action: 'Deploy' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect((results[0].response as { matched: boolean }).matched).toBe(true)
  })

  // TC-3.7: no matcher → all hooks for event execute
  it('TC-3.7: no matcher runs all hooks for the event', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => ({ hook: 1 }),
    })
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => ({ hook: 2 }),
    })

    const input: HookInput = { event: 'PreAction', action: 'Anything' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(2)
  })

  // TC-3.8: if condition matches → hook executes
  it('TC-3.8: if condition "Bash(git *)" matches Bash action with git target', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      if: 'Bash(git *)',
      callback: () => ({ ifMatched: true }),
    })

    const input: HookInput = {
      event: 'PreAction',
      action: 'Bash',
      target: 'git push origin main',
    }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect((results[0].response as { ifMatched: boolean }).ifMatched).toBe(true)
  })

  // TC-3.9: if condition doesn't match → hook skipped
  it('TC-3.9: if condition "Bash(git *)" does not match Edit action', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      if: 'Bash(git *)',
      callback: () => ({ ifMatched: true }),
    })

    const input: HookInput = {
      event: 'PreAction',
      action: 'Edit',
      target: 'src/main.ts',
    }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(0)
  })

  // TC-3.10: timeout
  it('TC-3.10: command with timeout 500ms on sleep 10 returns error', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: 'sleep 10',
      timeout: 500,
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].exitCode).toBe(-1)
    expect(results[0].stderr).toContain('timeout')
  })

  // TC-3.11: 3 hooks registered → 3 results
  it('TC-3.11: 3 hooks registered yield 3 results', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: 'echo "a"',
    })
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: 'echo "b"',
    })
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => ({ c: true }),
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(3)
  })

  // TC-3.12: register then unregister → hook no longer executes
  it('TC-3.12: unregistered hook does not execute', async () => {
    const engine = new HookEngine()
    const id = engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => ({ should: 'not run' }),
    })

    engine.unregister(id)

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(0)
  })

  // TC-3.E1: nonexistent command → error result, no crash
  it('TC-3.E1: nonexistent command returns error result without crashing', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'command',
      event: 'PreAction',
      command: '/nonexistent/command/that/does/not/exist',
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    // Should have a non-zero exit code (command not found)
    expect(results[0].exitCode).not.toBe(0)
  })

  // TC-3.E2: function throws → error result, no crash
  it('TC-3.E2: function that throws returns error result without crashing', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => {
        throw new Error('kaboom')
      },
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].error).toContain('kaboom')
    expect(results[0].response).toBeNull()
  })

  // HTTP error case: no server running
  it('HTTP hook to unreachable URL returns error without crashing', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'http',
      event: 'PreAction',
      url: 'http://127.0.0.1:1/nonexistent',
      timeout: 2000,
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(results[0].error).toBeDefined()
    expect(results[0].statusCode).toBe(0)
  })

  // once hooks
  it('once hook unregisters after first execution', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      once: true,
      callback: () => ({ ran: true }),
    })

    const input: HookInput = { event: 'PreAction' }

    // First execution should yield a result
    const results1 = await collect(engine.execute('PreAction', input))
    expect(results1).toHaveLength(1)

    // Second execution should yield nothing (hook was removed)
    const results2 = await collect(engine.execute('PreAction', input))
    expect(results2).toHaveLength(0)
  })

  // Duration tracking
  it('results include duration in milliseconds', async () => {
    const engine = new HookEngine()
    engine.register({
      type: 'function',
      event: 'PreAction',
      callback: () => ({ ok: true }),
    })

    const input: HookInput = { event: 'PreAction' }
    const results = await collect(engine.execute('PreAction', input))

    expect(results).toHaveLength(1)
    expect(typeof results[0].duration).toBe('number')
    expect(results[0].duration).toBeGreaterThanOrEqual(0)
  })
})
