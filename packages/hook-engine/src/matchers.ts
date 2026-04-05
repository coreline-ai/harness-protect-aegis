import type { HookConfig, HookEvent, HookInput } from './types.js'

/**
 * Parse an "if" condition string like "Bash(git *)" into
 * { action: "Bash", pattern: "git *" }.
 * Returns null if the string doesn't match the expected format.
 */
function parseIfCondition(condition: string): { action: string; pattern: string } | null {
  const match = condition.match(/^(\w+)\((.+)\)$/)
  if (!match) return null
  return { action: match[1], pattern: match[2] }
}

/**
 * Check if a target string matches a simple wildcard pattern.
 * Supports '*' as a wildcard that matches any characters.
 */
function matchesPattern(target: string, pattern: string): boolean {
  // Convert wildcard pattern to regex
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  const regexStr = '^' + escaped.replace(/\*/g, '.*') + '$'
  const regex = new RegExp(regexStr)
  return regex.test(target)
}

/**
 * Filter hooks that match the given event and input.
 *
 * Filtering steps:
 * 1. Match by event name
 * 2. Match by `matcher` (simple string equality or contains against input.action)
 * 3. Match by `if` condition (Action(pattern) format against action + target)
 */
export function getMatchingHooks(
  hooks: Array<{ config: HookConfig; id: string }>,
  event: HookEvent,
  input: HookInput,
): Array<{ config: HookConfig; id: string }> {
  return hooks.filter(({ config }) => {
    // Step 1: event must match
    if (config.event !== event) return false

    // Step 2: matcher filter
    if (config.matcher != null) {
      if (!input.action) return false
      // Simple string equality or contains
      if (input.action !== config.matcher && !input.action.includes(config.matcher)) {
        return false
      }
    }

    // Step 3: if condition filter
    if (config.if != null) {
      const parsed = parseIfCondition(config.if)
      if (!parsed) return false // unparseable condition → skip hook

      // Action name must match
      if (input.action !== parsed.action) return false

      // If a pattern is specified, check against target
      if (parsed.pattern !== '*') {
        const target = input.target ?? ''
        if (!matchesPattern(target, parsed.pattern)) return false
      }
    }

    return true
  })
}
