import type { PermissionRule, PermissionDecision } from './types.js'
import { matchPattern } from './ruleMatcher.js'

/**
 * PermissionGate evaluates an action + target against a set of permission rules
 * and returns a decision: allow, deny, ask, or passthrough.
 *
 * Priority order when multiple rules match: deny > ask > allow > passthrough.
 */
export class PermissionGate {
  private rules: PermissionRule[]

  constructor(rules: PermissionRule[] = []) {
    this.rules = [...rules]
  }

  // ── Rule management ──

  addRule(rule: PermissionRule): void {
    this.rules.push(rule)
  }

  addRules(rules: PermissionRule[]): void {
    this.rules.push(...rules)
  }

  setRules(rules: PermissionRule[]): void {
    this.rules = [...rules]
  }

  getRules(): PermissionRule[] {
    return [...this.rules]
  }

  // ── Core check ──

  check(action: string, target?: string): PermissionDecision {
    const effectiveTarget = target ?? ''

    // Step 1: find all rules matching this action
    const actionRules = this.rules.filter((r) => r.action === action)

    if (actionRules.length === 0) {
      return { behavior: 'passthrough' }
    }

    // Step 2: among matching-action rules, check pattern against target
    const matched: PermissionRule[] = []
    for (const rule of actionRules) {
      if (rule.pattern === undefined || rule.pattern === '') {
        // No pattern — matches everything for this action
        matched.push(rule)
      } else if (matchPattern(rule.pattern, effectiveTarget)) {
        matched.push(rule)
      }
    }

    if (matched.length === 0) {
      return { behavior: 'passthrough' }
    }

    // Step 3: priority — deny first, then ask, then allow
    const denyRule = matched.find((r) => r.behavior === 'deny')
    if (denyRule) {
      return {
        behavior: 'deny',
        rule: denyRule,
        reason: formatReason(denyRule, action, effectiveTarget),
      }
    }

    const askRule = matched.find((r) => r.behavior === 'ask')
    if (askRule) {
      return {
        behavior: 'ask',
        rule: askRule,
        question: formatQuestion(askRule, action, effectiveTarget),
      }
    }

    const allowRule = matched.find((r) => r.behavior === 'allow')
    if (allowRule) {
      return {
        behavior: 'allow',
        rule: allowRule,
      }
    }

    // Should not reach here if rules have valid behaviors, but be safe
    return { behavior: 'passthrough' }
  }
}

// ────────────────────────────── helpers ──────────────────────────────

function formatReason(
  rule: PermissionRule,
  action: string,
  target: string,
): string {
  const source = rule.source ? ` (source: ${rule.source})` : ''
  const pattern = rule.pattern ? `(${rule.pattern})` : ''
  return `Action "${action}" on "${target}" denied by rule ${rule.action}${pattern}${source}`
}

function formatQuestion(
  rule: PermissionRule,
  action: string,
  target: string,
): string {
  const pattern = rule.pattern ? `(${rule.pattern})` : ''
  return `Allow ${action} on "${target}"? Matched rule: ${rule.action}${pattern}`
}
