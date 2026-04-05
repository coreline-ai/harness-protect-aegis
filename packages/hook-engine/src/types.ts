export type HookEvent = string // 'PreAction' | 'PostAction' | 'SessionStart' | 'Setup' | 'SessionEnd' | etc.

export interface HookInput {
  event: HookEvent
  action?: string // e.g. "Bash", "Deploy", "Edit"
  target?: string // e.g. "git push origin main", "src/main.ts"
  [key: string]: unknown // arbitrary additional data
}

export interface BaseHookConfig {
  id?: string // auto-generated if not provided
  event: HookEvent // which event triggers this hook
  matcher?: string // optional: only run if action matches this string
  if?: string // optional: permission-rule-style filter e.g. "Bash(git *)"
  timeout?: number // timeout in ms (default 10000)
  once?: boolean // if true, unregister after first execution
}

export interface CommandHookConfig extends BaseHookConfig {
  type: 'command'
  command: string // shell command to execute
  shell?: string // shell to use (default: process.env.SHELL or '/bin/sh')
}

export interface HttpHookConfig extends BaseHookConfig {
  type: 'http'
  url: string // URL to POST to
  headers?: Record<string, string>
}

export interface FunctionHookConfig extends BaseHookConfig {
  type: 'function'
  callback: (
    input: HookInput,
  ) => HookResult | Promise<HookResult> | void | Promise<void>
}

export type HookConfig = CommandHookConfig | HttpHookConfig | FunctionHookConfig

export interface HookResult {
  hookId: string
  hookName: string // display name (command string, url, or "function")
  type: 'command' | 'http' | 'function'
  exitCode?: number // for command hooks
  stdout?: string // for command hooks
  stderr?: string // for command hooks
  statusCode?: number // for http hooks
  response?: unknown // for http hooks or function hooks
  message?: string // message to inject into system
  blocking: boolean // true if exit code === 2 (convention from Claude Code)
  error?: string // error message if execution failed
  duration: number // execution time in ms
}
