import { randomUUID } from 'crypto'
import type {
  HookConfig,
  HookEvent,
  HookInput,
  HookResult,
  CommandHookConfig,
  HttpHookConfig,
  FunctionHookConfig,
} from './types.js'
import { getMatchingHooks } from './matchers.js'
import { executeCommand } from './executors/command.js'
import { executeHttp } from './executors/http.js'
import { executeFunction } from './executors/function.js'

export class HookEngine {
  private hooks: Map<string, HookConfig> = new Map()

  /**
   * Register a hook. Returns its ID.
   */
  register(config: HookConfig): string {
    const id = config.id ?? randomUUID()
    const stored = { ...config, id }
    this.hooks.set(id, stored)
    return id
  }

  /**
   * Unregister a hook by ID. Returns true if it existed.
   */
  unregister(id: string): boolean {
    return this.hooks.delete(id)
  }

  /**
   * Get all registered hooks.
   */
  getHooks(): HookConfig[] {
    return [...this.hooks.values()]
  }

  /**
   * Execute all matching hooks for an event.
   * Yields results as each hook completes (parallel execution).
   *
   * Exit code 2 = blocking (Claude Code convention).
   */
  async *execute(
    event: HookEvent,
    input: HookInput,
    signal?: AbortSignal,
  ): AsyncGenerator<HookResult> {
    // Build hook entries with IDs
    const entries = [...this.hooks.entries()].map(([id, config]) => ({
      id,
      config,
    }))

    // Find matching hooks
    const matching = getMatchingHooks(entries, event, input)

    if (matching.length === 0) return

    // Track once-hooks to unregister after execution
    const onceIds: string[] = []

    // Execute all matching hooks in parallel
    const pending = matching.map(async ({ id, config }) => {
      const start = performance.now()
      let result: HookResult

      try {
        result = await this.executeOne(id, config, input, signal)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        result = {
          hookId: id,
          hookName: this.getHookName(config),
          type: config.type,
          blocking: false,
          error: msg,
          duration: performance.now() - start,
        }
      }

      result.duration = performance.now() - start

      if (config.once) {
        onceIds.push(id)
      }

      return result
    })

    // Wait for all and yield results
    const settled = await Promise.allSettled(pending)

    for (const entry of settled) {
      if (entry.status === 'fulfilled') {
        yield entry.value
      }
    }

    // Unregister once-hooks
    for (const id of onceIds) {
      this.hooks.delete(id)
    }
  }

  private getHookName(config: HookConfig): string {
    switch (config.type) {
      case 'command':
        return config.command
      case 'http':
        return config.url
      case 'function':
        return 'function'
    }
  }

  private async executeOne(
    id: string,
    config: HookConfig,
    input: HookInput,
    signal?: AbortSignal,
  ): Promise<HookResult> {
    const base = {
      hookId: id,
      hookName: this.getHookName(config),
      type: config.type as HookResult['type'],
      blocking: false,
      duration: 0,
    }

    switch (config.type) {
      case 'command': {
        const cmdConfig = config as CommandHookConfig
        const { exitCode, stdout, stderr } = await executeCommand({
          command: cmdConfig.command,
          timeout: cmdConfig.timeout,
          signal,
          shell: cmdConfig.shell,
        })

        return {
          ...base,
          exitCode,
          stdout,
          stderr,
          blocking: exitCode === 2,
        }
      }

      case 'http': {
        const httpConfig = config as HttpHookConfig
        const { statusCode, response, error } = await executeHttp({
          url: httpConfig.url,
          input,
          headers: httpConfig.headers,
          timeout: httpConfig.timeout,
          signal,
        })

        return {
          ...base,
          statusCode,
          response,
          error,
          blocking: false,
        }
      }

      case 'function': {
        const fnConfig = config as FunctionHookConfig
        const { response, error } = await executeFunction({
          callback: fnConfig.callback,
          input,
          timeout: fnConfig.timeout,
        })

        // If callback returned a HookResult-like object with a message, extract it
        const message =
          response && typeof response === 'object' && 'message' in response
            ? String((response as Record<string, unknown>).message)
            : undefined

        return {
          ...base,
          response,
          message,
          error,
          blocking: false,
        }
      }
    }
  }
}
