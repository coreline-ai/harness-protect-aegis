/**
 * Example: AI Coding CLI with harness-protect
 *
 * Shows how to use the harness to control what an AI coding assistant can do:
 * - git status: auto-allow
 * - git push: require confirmation
 * - rm -rf: always deny
 * - file edits: auto-backup before modification
 */
import { Harness } from '../packages/core/src/index.js'
import type { PermissionRule, HookConfig } from '../packages/core/src/index.js'

const rules: PermissionRule[] = [
  // Safe read operations — auto-allow
  { action: 'Bash', pattern: 'git status', behavior: 'allow' },
  { action: 'Bash', pattern: 'git diff *', behavior: 'allow' },
  { action: 'Bash', pattern: 'git log *', behavior: 'allow' },
  { action: 'Read', pattern: '*.ts', behavior: 'allow' },
  { action: 'Read', pattern: '*.js', behavior: 'allow' },

  // Dangerous — always deny
  { action: 'Bash', pattern: 'rm -rf *', behavior: 'deny' },
  { action: 'Edit', pattern: '.env*', behavior: 'deny' },

  // Needs confirmation
  { action: 'Bash', pattern: 'git push *', behavior: 'ask' },
  { action: 'Bash', pattern: 'git commit *', behavior: 'ask' },
]

const hooks: HookConfig[] = [
  // Log all actions
  {
    type: 'function',
    event: 'PostAction',
    callback: (input) => {
      console.log(`  [audit] ${input.action}: ${input.target}`)
    },
  },
  // Session greeting
  {
    type: 'function',
    event: 'Setup',
    callback: () => {
      console.log('  [setup] AI Coding CLI initialized with harness-protect')
    },
  },
]

async function main() {
  console.log('=== AI Coding CLI Example ===\n')

  const harness = new Harness({ permissionRules: rules, hookConfigs: hooks })
  await harness.init()

  // Simulate AI actions
  const actions = [
    { action: 'Bash', target: 'git status' },
    { action: 'Read', target: 'src/main.ts' },
    { action: 'Bash', target: 'rm -rf /' },
    { action: 'Bash', target: 'git push origin main' },
    { action: 'Edit', target: '.env.production' },
    { action: 'Bash', target: 'npm install' },
  ]

  for (const { action, target } of actions) {
    const result = await harness.execute(action, target)

    if (result.allowed) {
      console.log(`ALLOW  ${action}: ${target}`)
      await harness.postExecute(action, target, { success: true })
    } else {
      const detail = result.behavior === 'deny' ? result.reason
        : result.behavior === 'ask' ? `[confirmation needed] ${result.question}`
        : result.reason
      console.log(`BLOCK  ${action}: ${target} → ${result.behavior}: ${detail}`)
    }
  }

  console.log('\n=== Done ===')
  await harness.destroy()
}

main().catch(console.error)
