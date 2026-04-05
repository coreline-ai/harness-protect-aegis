import type { HookInput } from '../types.js'

export async function executeFunction(options: {
  callback: (input: HookInput) => unknown | Promise<unknown>
  input: HookInput
  timeout?: number // ms, default 10000
}): Promise<{ response: unknown; error?: string }> {
  const { callback, input, timeout = 10_000 } = options

  try {
    const result = await Promise.race([
      (async () => callback(input))(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout: function execution exceeded time limit')), timeout),
      ),
    ])

    return { response: result ?? null }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { response: null, error: msg }
  }
}
