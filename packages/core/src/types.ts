import type { PermissionRule } from '@harness-protect/permission-gate'
import type { SettingsLayer } from '@harness-protect/settings-loader'
import type { HookConfig } from '@harness-protect/hook-engine'

// ── Settings file schema ──

export interface HarnessSettingsFile {
  permissions?: {
    allow?: string[]   // "Bash(git *)", "Read(*.ts)" etc.
    deny?: string[]
    ask?: string[]
  }
  hooks?: {
    [event: string]: Array<{
      matcher?: string
      hooks: Array<{
        type: 'command' | 'http'
        command?: string
        url?: string
        headers?: Record<string, string>
        if?: string
        timeout?: number
        once?: boolean
      }>
    }>
  }
  [key: string]: unknown
}

// ── Constructor config ──

export interface HarnessConfig {
  /** Settings layers to load (if omitted, no file-based settings) */
  settingsLayers?: SettingsLayer[]

  /** Direct permission rules (merged with settings-loaded rules) */
  permissionRules?: PermissionRule[]

  /** Direct hook configs (merged with settings-loaded hooks) */
  hookConfigs?: HookConfig[]
}

// ── Execute result ──

export type ExecuteResult =
  | { allowed: true }
  | { allowed: false; behavior: 'deny'; reason: string }
  | { allowed: false; behavior: 'ask'; question: string }
  | { allowed: false; behavior: 'blocked'; reason: string }

// ── Post-execute result ──

export interface PostExecuteInfo {
  action: string
  target: string
  success: boolean
  [key: string]: unknown
}
