/**
 * Example: DevOps Deploy CLI with harness-protect
 *
 * Shows how to use the harness for deployment safety:
 * - staging: auto-allow
 * - production: require confirmation
 * - PreAction hook: health check before deploy
 * - PostAction hook: notification after deploy
 */
import { Harness } from '../packages/core/src/index.js'
import type { PermissionRule, HookConfig } from '../packages/core/src/index.js'

const rules: PermissionRule[] = [
  { action: 'Deploy', pattern: 'staging', behavior: 'allow' },
  { action: 'Deploy', pattern: 'production', behavior: 'ask' },
  { action: 'Rollback', pattern: 'staging', behavior: 'allow' },
  { action: 'Rollback', pattern: 'production', behavior: 'ask' },
  { action: 'Deploy', pattern: 'production-force', behavior: 'deny' },
]

const hooks: HookConfig[] = [
  // Health check before any deploy
  {
    type: 'command',
    event: 'PreAction',
    matcher: 'Deploy',
    command: 'echo "Running health check..." && echo "Health OK"',
  },
  // Notification after deploy
  {
    type: 'function',
    event: 'PostAction',
    matcher: 'Deploy',
    callback: (input) => {
      console.log(`  [notify] Deploy to ${input.target} completed`)
    },
  },
  // Audit log for all actions
  {
    type: 'function',
    event: 'PostAction',
    callback: (input) => {
      console.log(`  [audit] ${new Date().toISOString()} | ${input.action} → ${input.target}`)
    },
  },
]

async function main() {
  console.log('=== DevOps Deploy Example ===\n')

  const harness = new Harness({ permissionRules: rules, hookConfigs: hooks })
  await harness.init()

  const actions = [
    { action: 'Deploy', target: 'staging' },
    { action: 'Deploy', target: 'production' },
    { action: 'Deploy', target: 'production-force' },
    { action: 'Rollback', target: 'staging' },
  ]

  for (const { action, target } of actions) {
    const result = await harness.execute(action, target)

    if (result.allowed) {
      console.log(`ALLOW  ${action}: ${target}`)
      // Simulate actual deploy...
      await harness.postExecute(action, target, { success: true })
    } else {
      const detail = result.behavior === 'deny' ? result.reason
        : result.behavior === 'ask' ? `[confirmation needed]`
        : result.reason
      console.log(`BLOCK  ${action}: ${target} → ${result.behavior} ${detail}`)
    }
  }

  console.log('\n=== Done ===')
  await harness.destroy()
}

main().catch(console.error)
