export { Harness, createHarness } from './Harness.js'
export type {
  HarnessConfig,
  HarnessSettingsFile,
  ExecuteResult,
  PostExecuteInfo,
} from './types.js'

// Re-export sub-modules for independent use
export { PermissionGate, parseRule, matchPattern } from '@aegis/permission-gate'
export type { PermissionRule, PermissionDecision } from '@aegis/permission-gate'
export { SettingsLoader } from '@aegis/settings-loader'
export type { SettingsLayer } from '@aegis/settings-loader'
export { HookEngine } from '@aegis/hook-engine'
export type { HookConfig, HookResult, HookInput } from '@aegis/hook-engine'
