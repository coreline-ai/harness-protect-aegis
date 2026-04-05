/**
 * Example: Data Pipeline with harness-protect
 *
 * Shows how to use the harness for data access control:
 * - analytics tables: auto-allow read
 * - PII tables: deny
 * - production write: deny
 * - PostAction hook: audit logging
 */
import { Harness } from '../packages/core/src/index.js'
import type { PermissionRule, HookConfig } from '../packages/core/src/index.js'

const rules: PermissionRule[] = [
  // Read access
  { action: 'Query', pattern: 'analytics.*', behavior: 'allow' },
  { action: 'Query', pattern: 'logs.*', behavior: 'allow' },
  { action: 'Query', pattern: 'users.personal_*', behavior: 'deny' },

  // Write access
  { action: 'Write', pattern: 'staging.*', behavior: 'allow' },
  { action: 'Write', pattern: 'production.*', behavior: 'deny' },

  // DDL
  { action: 'DDL', pattern: 'DROP *', behavior: 'deny' },
  { action: 'DDL', pattern: 'TRUNCATE *', behavior: 'deny' },
  { action: 'DDL', pattern: 'ALTER *', behavior: 'ask' },
]

const hooks: HookConfig[] = [
  // Audit log every query
  {
    type: 'function',
    event: 'PostAction',
    callback: (input) => {
      console.log(`  [audit] ${new Date().toISOString()} | ${input.action}(${input.target}) | success=${input.success ?? 'unknown'}`)
    },
  },
]

async function main() {
  console.log('=== Data Pipeline Example ===\n')

  const harness = new Harness({ permissionRules: rules, hookConfigs: hooks })
  await harness.init()

  const actions = [
    { action: 'Query', target: 'analytics.events' },
    { action: 'Query', target: 'logs.api_requests' },
    { action: 'Query', target: 'users.personal_email' },
    { action: 'Write', target: 'staging.temp_results' },
    { action: 'Write', target: 'production.orders' },
    { action: 'DDL', target: 'DROP TABLE users' },
    { action: 'DDL', target: 'ALTER TABLE analytics ADD COLUMN foo' },
  ]

  for (const { action, target } of actions) {
    const result = await harness.execute(action, target)

    if (result.allowed) {
      console.log(`ALLOW  ${action}: ${target}`)
      await harness.postExecute(action, target, { success: true })
    } else {
      const detail = result.behavior === 'deny' ? 'DENIED'
        : result.behavior === 'ask' ? 'NEEDS APPROVAL'
        : 'BLOCKED'
      console.log(`BLOCK  ${action}: ${target} → ${detail}`)
    }
  }

  console.log('\n=== Done ===')
  await harness.destroy()
}

main().catch(console.error)
