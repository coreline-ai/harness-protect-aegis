export { Harness, createHarness } from './Harness.js'
export type {
  HarnessConfig,
  HarnessSettingsFile,
  ExecuteResult,
  PostExecuteInfo,
} from './types.js'

// Re-export sub-modules for independent use
export { PermissionGate, parseRule, matchPattern } from '@harness-protect/permission-gate'
export type { PermissionRule, PermissionDecision } from '@harness-protect/permission-gate'
export { SettingsLoader } from '@harness-protect/settings-loader'
export type { SettingsLayer } from '@harness-protect/settings-loader'
export { HookEngine } from '@harness-protect/hook-engine'
export type { HookConfig, HookResult, HookInput } from '@harness-protect/hook-engine'
