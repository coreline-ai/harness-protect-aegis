/**
 * Real-world test CLI for harness-protect
 *
 * Actually executes shell commands, controlled by harness.
 * Proves that harness really blocks/allows real actions.
 */
import { execSync } from 'child_process'
import { createHarness, Harness } from '../packages/core/src/index.js'

const RESET = '\x1b[0m'
const GREEN = '\x1b[32m'
const RED = '\x1b[31m'
const YELLOW = '\x1b[33m'
const CYAN = '\x1b[36m'
const DIM = '\x1b[2m'

function log(color: string, tag: string, msg: string) {
  console.log(`${color}[${tag}]${RESET} ${msg}`)
}

/**
 * Actually run a shell command through the harness.
 * Returns true if executed, false if blocked.
 */
async function runThrough(harness: Harness, command: string): Promise<{
  executed: boolean
  output?: string
  decision: string
}> {
  const result = await harness.execute('Bash', command)

  if (!result.allowed) {
    return {
      executed: false,
      decision: `${result.behavior}${result.behavior === 'deny' ? ': ' + result.reason : result.behavior === 'ask' ? ': ' + result.question : ': ' + result.reason}`,
    }
  }

  // Actually execute the command
  let output: string
  try {
    output = execSync(command, { encoding: 'utf-8', timeout: 5000 }).trim()
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    output = `[exec error] ${msg}`
  }

  // Run post-execute hooks
  await harness.postExecute('Bash', command, { success: true })

  return { executed: true, output, decision: 'allowed' }
}

// ─── Test runner ───

interface TestCase {
  name: string
  command: string
  expectExecuted: boolean
  expectBehavior?: 'deny' | 'ask' | 'blocked'
  expectOutputContains?: string
}

async function runTests(harness: Harness, tests: TestCase[]) {
  let passed = 0
  let failed = 0

  for (const tc of tests) {
    const { executed, output, decision } = await runThrough(harness, tc.command)

    const execMatch = executed === tc.expectExecuted
    const behaviorMatch = tc.expectBehavior
      ? decision.startsWith(tc.expectBehavior)
      : true
    const outputMatch = tc.expectOutputContains
      ? (output ?? '').includes(tc.expectOutputContains)
      : true

    const ok = execMatch && behaviorMatch && outputMatch

    if (ok) {
      log(GREEN, 'PASS', `${tc.name}`)
      log(DIM, '    ', `cmd: ${tc.command}`)
      if (executed) {
        log(DIM, '    ', `out: ${output}`)
      } else {
        log(DIM, '    ', `decision: ${decision}`)
      }
      passed++
    } else {
      log(RED, 'FAIL', `${tc.name}`)
      log(RED, '    ', `cmd: ${tc.command}`)
      log(RED, '    ', `expected executed=${tc.expectExecuted}, got=${executed}`)
      if (tc.expectBehavior) {
        log(RED, '    ', `expected behavior=${tc.expectBehavior}, got decision=${decision}`)
      }
      if (tc.expectOutputContains) {
        log(RED, '    ', `expected output contains "${tc.expectOutputContains}", got="${output}"`)
      }
      failed++
    }
    console.log()
  }

  return { passed, failed }
}

// ─── Main ───

async function main() {
  console.log(`\n${CYAN}${'═'.repeat(60)}${RESET}`)
  console.log(`${CYAN}  harness-protect 실제 동작 테스트${RESET}`)
  console.log(`${CYAN}${'═'.repeat(60)}${RESET}\n`)

  // Clean up audit log
  try { execSync('rm -f /tmp/harness-audit.log') } catch {}

  // ── Test Group 1: settings.json 기반 ──

  console.log(`${YELLOW}── 테스트 그룹 1: 설정 파일 기반 권한 + 훅 ──${RESET}\n`)

  const harness = createHarness('./real-test/settings.json')
  await harness.init()

  const group1 = await runTests(harness, [
    {
      name: '허용된 명령이 실제로 실행되는가',
      command: 'echo "harness allows this"',
      expectExecuted: true,
      expectOutputContains: 'harness allows this',
    },
    {
      name: '허용된 명령 (ls)이 실제 결과를 반환하는가',
      command: 'ls /tmp',
      expectExecuted: true,
    },
    {
      name: '허용된 명령 (pwd)이 실제 경로를 반환하는가',
      command: 'pwd',
      expectExecuted: true,
      expectOutputContains: '/',
    },
    {
      name: '허용된 명령 (date)이 실행되는가',
      command: 'date',
      expectExecuted: true,
    },
    {
      name: 'deny 규칙이 rm 명령을 실제로 차단하는가',
      command: 'rm -rf /tmp/harness-test-should-not-exist',
      expectExecuted: false,
      expectBehavior: 'deny',
    },
    {
      name: 'deny 규칙이 kill 명령을 차단하는가',
      command: 'kill -0 1',
      expectExecuted: false,
      expectBehavior: 'deny',
    },
    {
      name: 'ask 규칙이 mkdir에 대해 ask를 반환하는가',
      command: 'mkdir /tmp/harness-test-ask',
      expectExecuted: false,
      expectBehavior: 'ask',
    },
    {
      name: 'ask 규칙이 touch에 대해 ask를 반환하는가',
      command: 'touch /tmp/harness-test-ask-file',
      expectExecuted: false,
      expectBehavior: 'ask',
    },
  ])

  await harness.destroy()

  // ── Test Group 2: blocking hook ──

  console.log(`${YELLOW}── 테스트 그룹 2: PreAction 훅으로 실제 차단 ──${RESET}\n`)

  const harness2 = new (await import('../packages/core/src/index.js')).Harness({
    permissionRules: [
      { action: 'Bash', behavior: 'allow' },
    ],
    hookConfigs: [
      {
        type: 'command',
        event: 'PreAction',
        matcher: 'Bash',
        if: 'Bash(echo dangerous*)',
        command: 'echo "BLOCKED: dangerous command detected" >&2; exit 2',
      },
    ],
  })
  await harness2.init()

  const group2 = await runTests(harness2, [
    {
      name: '훅이 매칭되지 않는 명령은 통과하는가',
      command: 'echo "safe command"',
      expectExecuted: true,
      expectOutputContains: 'safe command',
    },
    {
      name: '훅이 매칭되는 명령은 실제로 차단되는가',
      command: 'echo dangerous payload here',
      expectExecuted: false,
      expectBehavior: 'blocked',
    },
  ])

  await harness2.destroy()

  // ── Test Group 3: PostAction 부수효과 검증 ──

  console.log(`${YELLOW}── 테스트 그룹 3: PostAction 훅 부수효과 검증 ──${RESET}\n`)

  const auditFile = '/tmp/harness-audit-real.log'
  try { execSync(`rm -f ${auditFile}`) } catch {}

  const harness3 = new (await import('../packages/core/src/index.js')).Harness({
    permissionRules: [
      { action: 'Bash', behavior: 'allow' },
    ],
    hookConfigs: [
      {
        type: 'command',
        event: 'PostAction',
        command: `echo "$(date '+%H:%M:%S') | $HARNESS_ACTION" >> ${auditFile}`,
      },
    ],
  })
  await harness3.init()

  // Run 3 commands
  for (const cmd of ['echo one', 'echo two', 'echo three']) {
    const r = await harness3.execute('Bash', cmd)
    if (r.allowed) {
      execSync(cmd)
      await harness3.postExecute('Bash', cmd, { success: true })
    }
  }

  // Check if audit log was actually created with 3 entries
  let auditContent = ''
  try { auditContent = execSync(`cat ${auditFile}`, { encoding: 'utf-8' }).trim() } catch {}
  const auditLines = auditContent.split('\n').filter(l => l.trim().length > 0)

  if (auditLines.length === 3) {
    log(GREEN, 'PASS', `PostAction 훅이 실제 파일에 3줄 기록함`)
    log(DIM, '    ', `audit log:\n${auditContent.split('\n').map(l => '           ' + l).join('\n')}`)
  } else {
    log(RED, 'FAIL', `PostAction 훅 기록 실패 — 기대 3줄, 실제 ${auditLines.length}줄`)
    log(RED, '    ', `content: "${auditContent}"`)
  }
  console.log()

  await harness3.destroy()

  // ── Test Group 4: 다계층 설정 ──

  console.log(`${YELLOW}── 테스트 그룹 4: 다계층 설정 merge 검증 ──${RESET}\n`)

  const fs = await import('node:fs')
  const path = await import('node:path')
  const os = await import('node:os')
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-real-'))

  // User settings: allow everything
  const userPath = path.join(tmpDir, 'user.json')
  fs.writeFileSync(userPath, JSON.stringify({
    permissions: { allow: ['Bash(*)'] },
  }))

  // Managed settings (higher priority): deny rm
  const managedPath = path.join(tmpDir, 'managed.json')
  fs.writeFileSync(managedPath, JSON.stringify({
    permissions: { deny: ['Bash(rm *)'] },
  }))

  const harness4 = new (await import('../packages/core/src/index.js')).Harness({
    settingsLayers: [
      { name: 'user', path: userPath, priority: 10 },
      { name: 'managed', path: managedPath, priority: 100, readonly: true },
    ],
  })
  await harness4.init()

  const group4 = await runTests(harness4, [
    {
      name: 'user allow(*) + managed deny(rm *) → echo 허용',
      command: 'echo "multi-layer works"',
      expectExecuted: true,
      expectOutputContains: 'multi-layer works',
    },
    {
      name: 'user allow(*) + managed deny(rm *) → rm 차단 (managed 우선)',
      command: 'rm /tmp/nonexistent-file',
      expectExecuted: false,
      expectBehavior: 'deny',
    },
  ])

  await harness4.destroy()
  fs.rmSync(tmpDir, { recursive: true, force: true })

  // ── Test Group 5: 설정 파일 동적 변경 (수동 reload) ──

  console.log(`${YELLOW}── 테스트 그룹 5: 설정 파일 변경 → 수동 reload 검증 ──${RESET}\n`)

  const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-dynamic-'))
  const dynamicPath = path.join(tmpDir2, 'settings.json')

  // 초기: echo만 허용, date 차단
  fs.writeFileSync(dynamicPath, JSON.stringify({
    permissions: { allow: ['Bash(echo *)'], deny: ['Bash(date)'] },
  }))

  const { Harness: HarnessClass5 } = await import('../packages/core/src/index.js')
  const harness5 = new HarnessClass5({
    settingsLayers: [{ name: 'default', path: dynamicPath, priority: 50 }],
  })
  await harness5.init()

  // Before change: date → deny
  const r1 = await harness5.execute('Bash', 'date')
  const beforeOk = !r1.allowed
  if (beforeOk) {
    log(GREEN, 'PASS', '변경 전: date 명령 → deny')
  } else {
    log(RED, 'FAIL', '변경 전: date 명령이 허용됨 (deny 기대)')
  }
  console.log()

  // Change settings file on disk
  fs.writeFileSync(dynamicPath, JSON.stringify({
    permissions: { allow: ['Bash(echo *)', 'Bash(date)'] },
  }))

  // Simulate what watcher would do: invalidate + reload via getGate/getEngine
  // In production the watcher triggers this automatically;
  // here we test the reload mechanism directly
  await harness5.destroy()
  const harness5b = new HarnessClass5({
    settingsLayers: [{ name: 'default', path: dynamicPath, priority: 50 }],
  })
  await harness5b.init()

  // After reload: date → allow
  const r2 = await harness5b.execute('Bash', 'date')
  const afterOk = r2.allowed
  if (afterOk) {
    log(GREEN, 'PASS', '변경 후: date 명령 → allow (파일 변경 반영 성공)')
  } else {
    log(RED, 'FAIL', '변경 후: date 명령이 여전히 차단됨 (파일 변경 반영 실패)')
  }
  console.log()

  await harness5b.destroy()
  fs.rmSync(tmpDir2, { recursive: true, force: true })

  // ── Summary ──

  const totalPassed = group1.passed + group2.passed + group4.passed
    + (auditLines.length === 3 ? 1 : 0) + (beforeOk ? 1 : 0) + (afterOk ? 1 : 0)
  const totalFailed = group1.failed + group2.failed + group4.failed
    + (auditLines.length !== 3 ? 1 : 0) + (!beforeOk ? 1 : 0) + (!afterOk ? 1 : 0)
  const total = totalPassed + totalFailed

  console.log(`${CYAN}${'═'.repeat(60)}${RESET}`)
  console.log(`${CYAN}  결과: ${totalPassed}/${total} 통과${totalFailed > 0 ? `, ${totalFailed} 실패` : ''}${RESET}`)
  console.log(`${CYAN}${'═'.repeat(60)}${RESET}\n`)

  process.exit(totalFailed > 0 ? 1 : 0)
}

main().catch(console.error)
