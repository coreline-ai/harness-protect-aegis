import { PermissionGate, parseRule } from '@harness-protect/permission-gate'
import type { PermissionRule } from '@harness-protect/permission-gate'
import { SettingsLoader } from '@harness-protect/settings-loader'
import { HookEngine } from '@harness-protect/hook-engine'
import type { HookConfig, HookResult } from '@harness-protect/hook-engine'
import type {
  HarnessConfig,
  HarnessSettingsFile,
  ExecuteResult,
  PostExecuteInfo,
} from './types.js'
import { runSetupHooks, runSessionEndHooks } from './lifecycle.js'

/**
 * Harness — the unified middleware that combines Settings Loader, Permission Gate, and Hook Engine.
 *
 * Usage:
 *   const harness = new Harness(config)
 *   await harness.init()
 *   const result = await harness.execute('Bash', 'git push origin main')
 *   if (result.allowed) { // run the action }
 *   await harness.postExecute('Bash', 'git push origin main', { success: true })
 *   await harness.destroy()
 */
export class Harness {
  private settingsLoader: SettingsLoader<HarnessSettingsFile> | null = null
  private gate: PermissionGate
  private engine: HookEngine
  private config: HarnessConfig
  private watcher: { dispose(): void } | null = null
  private initialized = false

  constructor(config: HarnessConfig = {}) {
    this.config = config
    this.gate = new PermissionGate(config.permissionRules ?? [])
    this.engine = new HookEngine()

    // Register direct hook configs
    if (config.hookConfigs) {
      for (const hc of config.hookConfigs) {
        this.engine.register(hc)
      }
    }

    // Set up settings loader if layers provided
    if (config.settingsLayers && config.settingsLayers.length > 0) {
      this.settingsLoader = new SettingsLoader<HarnessSettingsFile>(config.settingsLayers)
    }
  }

  /**
   * Initialize: load settings, apply rules/hooks from settings, run Setup hooks.
   */
  async init(): Promise<void> {
    if (this.initialized) return

    this.loadFromSettings()

    // Watch for settings changes
    if (this.settingsLoader) {
      this.watcher = this.settingsLoader.watch(() => {
        this.reloadFromSettings()
      })
    }

    // Run Setup hooks
    await runSetupHooks(this.engine)

    this.initialized = true
  }

  /**
   * Core: check if an action is allowed.
   *
   * Pipeline:
   * 1. PermissionGate.check() → deny/ask → return immediately
   * 2. HookEngine.execute('PreAction') → blocking hook → return blocked
   * 3. All passed → { allowed: true }
   */
  async execute(action: string, target: string = ''): Promise<ExecuteResult> {
    // Step 1: Permission check
    const decision = this.gate.check(action, target)

    if (decision.behavior === 'deny') {
      return { allowed: false, behavior: 'deny', reason: decision.reason }
    }

    if (decision.behavior === 'ask') {
      return { allowed: false, behavior: 'ask', question: decision.question }
    }

    // Step 2: PreAction hooks
    const hookResults: HookResult[] = []
    for await (const result of this.engine.execute('PreAction', {
      event: 'PreAction',
      action,
      target,
    })) {
      hookResults.push(result)
      if (result.blocking) {
        const reason = result.stderr || result.stdout || result.error || 'Blocked by hook'
        return { allowed: false, behavior: 'blocked', reason: reason.trim() }
      }
    }

    // Step 3: All checks passed
    return { allowed: true }
  }

  /**
   * Run PostAction hooks after the app has executed the action.
   */
  async postExecute(action: string, target: string, info?: Partial<PostExecuteInfo>): Promise<HookResult[]> {
    const results: HookResult[] = []
    for await (const result of this.engine.execute('PostAction', {
      event: 'PostAction',
      action,
      target,
      ...info,
    })) {
      results.push(result)
    }
    return results
  }

  /**
   * Get the current merged settings (if settings loader is configured).
   */
  getSettings(): HarnessSettingsFile | null {
    if (!this.settingsLoader) return null
    return this.settingsLoader.load().merged
  }

  /**
   * Get the Permission Gate instance for direct manipulation.
   */
  getGate(): PermissionGate {
    return this.gate
  }

  /**
   * Get the Hook Engine instance for direct manipulation.
   */
  getEngine(): HookEngine {
    return this.engine
  }

  /**
   * Clean up: run SessionEnd hooks, stop watchers.
   */
  async destroy(): Promise<void> {
    if (!this.initialized) return

    await runSessionEndHooks(this.engine)

    if (this.watcher) {
      this.watcher.dispose()
      this.watcher = null
    }

    this.initialized = false
  }

  // ── Internal ──

  private loadFromSettings(): void {
    if (!this.settingsLoader) return

    const { merged } = this.settingsLoader.load()
    this.applySettings(merged)
  }

  private reloadFromSettings(): void {
    // Re-apply settings: clear old settings-derived rules/hooks and re-apply
    // Keep directly-configured rules/hooks, replace settings-derived ones
    this.gate.setRules(this.config.permissionRules ?? [])

    // Clear all hooks and re-register direct ones
    for (const hook of this.engine.getHooks()) {
      if (hook.id) this.engine.unregister(hook.id)
    }
    if (this.config.hookConfigs) {
      for (const hc of this.config.hookConfigs) {
        this.engine.register(hc)
      }
    }

    this.loadFromSettings()
  }

  private applySettings(settings: HarnessSettingsFile): void {
    // Apply permission rules from settings
    if (settings.permissions) {
      const rules = settingsPermissionsToRules(settings.permissions)
      this.gate.addRules(rules)
    }

    // Apply hooks from settings
    if (settings.hooks) {
      const hookConfigs = settingsHooksToConfigs(settings.hooks)
      for (const hc of hookConfigs) {
        this.engine.register(hc)
      }
    }
  }
}

// ── Factory ──

/**
 * Create a Harness from a single settings file path (convenience).
 */
export function createHarness(settingsPath: string, priority = 50): Harness {
  return new Harness({
    settingsLayers: [{ name: 'default', path: settingsPath, priority }],
  })
}

// ── Converters ──

function settingsPermissionsToRules(
  permissions: NonNullable<HarnessSettingsFile['permissions']>,
): PermissionRule[] {
  const rules: PermissionRule[] = []

  const convert = (strings: string[] | undefined, behavior: 'allow' | 'deny' | 'ask') => {
    if (!strings) return
    for (const s of strings) {
      const parsed = parseRule(s)
      if (parsed) {
        rules.push({
          action: parsed.action,
          pattern: parsed.pattern,
          behavior,
          source: 'settings',
        })
      }
    }
  }

  convert(permissions.allow, 'allow')
  convert(permissions.deny, 'deny')
  convert(permissions.ask, 'ask')

  return rules
}

function settingsHooksToConfigs(
  hooks: NonNullable<HarnessSettingsFile['hooks']>,
): HookConfig[] {
  const configs: HookConfig[] = []

  for (const [event, matchers] of Object.entries(hooks)) {
    for (const matcherGroup of matchers) {
      for (const hookDef of matcherGroup.hooks) {
        const base = {
          event,
          matcher: matcherGroup.matcher,
          if: hookDef.if,
          timeout: hookDef.timeout ? hookDef.timeout * 1000 : undefined, // settings use seconds, engine uses ms
          once: hookDef.once,
        }

        if (hookDef.type === 'command' && hookDef.command) {
          configs.push({ ...base, type: 'command', command: hookDef.command })
        } else if (hookDef.type === 'http' && hookDef.url) {
          configs.push({ ...base, type: 'http', url: hookDef.url, headers: hookDef.headers })
        }
      }
    }
  }

  return configs
}
