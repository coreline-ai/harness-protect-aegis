import type { HookEngine } from '@harness-protect/hook-engine'

/**
 * Run Setup hooks during initialization.
 */
export async function runSetupHooks(engine: HookEngine): Promise<void> {
  const results = engine.execute('Setup', { event: 'Setup', trigger: 'init' })
  // Drain the generator — we don't block on Setup hook results
  for await (const _ of results) {
    // consumed
  }
}

/**
 * Run SessionEnd hooks during teardown.
 */
export async function runSessionEndHooks(engine: HookEngine): Promise<void> {
  const results = engine.execute('SessionEnd', { event: 'SessionEnd', reason: 'destroy' })
  for await (const _ of results) {
    // consumed
  }
}
