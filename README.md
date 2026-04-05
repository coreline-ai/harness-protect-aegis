<div align="center">

# harness-protect

<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
<img src="https://img.shields.io/badge/Node.js_18+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
<img src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest" />
<img src="https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white" alt="Zod" />

<br />

<img src="https://img.shields.io/badge/tests-78%20passed-brightgreen?style=flat-square" alt="Tests" />
<img src="https://img.shields.io/badge/real--world_tests-15%2F15-brightgreen?style=flat-square" alt="Real-world Tests" />
<img src="https://img.shields.io/badge/source-1%2C497_LOC-blue?style=flat-square" alt="Lines of Code" />
<img src="https://img.shields.io/badge/packages-4-blue?style=flat-square" alt="Packages" />
<img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License" />

<br /><br />

**설정 파일 하나로 앱의 모든 행위를 제어하는 미들웨어**

*Permission Gate + Hook Engine + Settings Loader = Complete Harness*

<br />

[Quick Start](#-quick-start) · [Modules](#-modules) · [API Reference](#-api-reference) · [Examples](#-examples) · [Real-world Test](#-real-world-test)

</div>

---

## What is this?

앱이 실행하는 **모든 행위**(셸 명령, 파일 수정, API 호출, 배포 등)를 **코드 수정 없이** 설정 파일만으로 제어합니다.

```
앱 코드:  "rm -rf / 실행할게"
하네스:   "settings.json에 deny 규칙 있음 → 차단"
```

```
┌─────────────────────────────────────────────────┐
│  앱: 행위 요청  ("Bash: git push origin main")  │
└────────────────────┬────────────────────────────┘
                     ▼
┌─────────────────────────────────────────────────┐
│  harness.execute('Bash', 'git push origin main')│
│                                                 │
│  1. Settings Loader  → 설정 파일 로드 + merge   │
│  2. Permission Gate  → allow / deny / ask       │
│  3. Hook Engine      → PreAction 훅 실행        │
│     → exit code 2이면 차단                      │
│  4. 앱에 허가 반환                              │
│  5. Hook Engine      → PostAction 훅 실행       │
└─────────────────────────────────────────────────┘
```

---

## Features

| Feature | Description |
|:--------|:------------|
| :shield: **Permission Gate** | `allow` / `deny` / `ask` 규칙으로 행위 허용/차단/확인 |
| :hook: **Hook Engine** | 행위 전후에 셸 명령 / HTTP 호출 / 함수 콜백 자동 실행 |
| :gear: **Settings Loader** | 다계층 설정 파일 (user < project < managed) 로드 + merge |
| :jigsaw: **Modular** | 3개 모듈 독립 사용 가능, 조합하면 완전한 하네스 |
| :zap: **Zero Config** | 설정 없으면 모든 행위 허용 (점진적 도입 가능) |
| :repeat: **Hot Reload** | 설정 파일 변경 시 자동 반영 |
| :test_tube: **Tested** | 78개 단위 테스트 + 15개 실동작 테스트 |

---

## Quick Start

### 1. Install

```bash
cd harness-protect
npm install
```

### 2. Create `settings.json`

```json
{
  "permissions": {
    "allow": ["Bash(git status)", "Read(*.ts)"],
    "deny":  ["Bash(rm -rf *)", "Edit(.env*)"],
    "ask":   ["Bash(git push *)"]
  }
}
```

### 3. Use in your app

```typescript
import { createHarness } from '@harness-protect/core'

const harness = createHarness('./settings.json')
await harness.init()

const result = await harness.execute('Bash', 'rm -rf /')

if (result.allowed) {
  // run the command
} else {
  console.log(result.behavior) // 'deny'
  console.log(result.reason)   // 'Action "Bash" on "rm -rf /" denied by rule Bash(rm -rf *)'
}

await harness.destroy()
```

**That's it.** Change `settings.json` to change behavior. No code changes needed.

---

## Modules

harness-protect is a monorepo with 4 packages. Each can be used independently.

```
harness-protect/
├── packages/
│   ├── permission-gate/    @harness-protect/permission-gate    347 LOC
│   ├── settings-loader/    @harness-protect/settings-loader    292 LOC
│   ├── hook-engine/        @harness-protect/hook-engine        406 LOC
│   └── core/               @harness-protect/core               369 LOC
├── examples/               3 complete examples
└── real-test/              Real-world integration tests
```

### Module 1: Permission Gate

<img src="https://img.shields.io/badge/module-permission--gate-blue?style=flat-square" alt="permission-gate" /> <img src="https://img.shields.io/badge/tests-32_passed-brightgreen?style=flat-square" alt="32 tests" /> <img src="https://img.shields.io/badge/347_LOC-blue?style=flat-square" alt="347 LOC" />

행위를 **허용 / 차단 / 확인** 판정합니다.

```typescript
import { PermissionGate } from '@harness-protect/permission-gate'

const gate = new PermissionGate([
  { action: 'Bash', pattern: 'git *',    behavior: 'allow' },
  { action: 'Bash', pattern: 'rm -rf *', behavior: 'deny' },
  { action: 'Bash', pattern: 'git push *', behavior: 'ask' },
])

gate.check('Bash', 'git status')           // { behavior: 'allow' }
gate.check('Bash', 'rm -rf /')             // { behavior: 'deny', reason: '...' }
gate.check('Bash', 'git push origin main') // { behavior: 'ask', question: '...' }
gate.check('Deploy', 'staging')            // { behavior: 'passthrough' }
```

> **Priority:** `deny` > `ask` > `allow` > `passthrough`

**Pattern syntax:**

| Pattern | Matches | Example |
|:--------|:--------|:--------|
| `git status` | Exact string | `git status` only |
| `git *` | Wildcard | `git status`, `git push`, bare `git` |
| `git:*` | Prefix (legacy) | `git`, `git status`, `git push origin main` |
| `*.ts` | Glob | `main.ts`, `index.ts` |
| `src/**/*.ts` | Nested glob | `src/utils/helper.ts` |

### Module 2: Settings Loader

<img src="https://img.shields.io/badge/module-settings--loader-blue?style=flat-square" alt="settings-loader" /> <img src="https://img.shields.io/badge/tests-12_passed-brightgreen?style=flat-square" alt="12 tests" /> <img src="https://img.shields.io/badge/292_LOC-blue?style=flat-square" alt="292 LOC" />

다계층 설정 파일을 로드하고, 우선순위로 merge합니다.

```typescript
import { SettingsLoader } from '@harness-protect/settings-loader'

const loader = new SettingsLoader([
  { name: 'user',    path: '~/.myapp/settings.json', priority: 10 },
  { name: 'project', path: '.myapp/settings.json',   priority: 30 },
  { name: 'managed', path: '/etc/myapp/policy.json',  priority: 100, readonly: true },
])

const { merged, errors } = loader.load()
// managed(100) > project(30) > user(10) 순으로 덮어씀
```

**Merge rules:**

| Type | Behavior |
|:-----|:---------|
| Object | Deep merge (keys from both layers) |
| Array | Higher priority **replaces** entirely |
| Primitive | Higher priority **overwrites** |
| Missing file | Skipped silently |

### Module 3: Hook Engine

<img src="https://img.shields.io/badge/module-hook--engine-blue?style=flat-square" alt="hook-engine" /> <img src="https://img.shields.io/badge/tests-17_passed-brightgreen?style=flat-square" alt="17 tests" /> <img src="https://img.shields.io/badge/406_LOC-blue?style=flat-square" alt="406 LOC" />

이벤트 기반으로 **셸 명령 / HTTP 호출 / 함수 콜백**을 자동 실행합니다.

```typescript
import { HookEngine } from '@harness-protect/hook-engine'

const engine = new HookEngine()

// Shell command hook
engine.register({
  type: 'command',
  event: 'PreAction',
  matcher: 'Deploy',
  command: 'curl -sf http://api/health || exit 2',
})

// Function hook
engine.register({
  type: 'function',
  event: 'PostAction',
  callback: (input) => console.log(`Done: ${input.action}`),
})

// Execute
for await (const result of engine.execute('PreAction', { event: 'PreAction', action: 'Deploy' })) {
  if (result.blocking) {
    console.log('Health check failed — deploy blocked')
  }
}
```

**Hook types:**

| Type | Runs | Blocking? |
|:-----|:-----|:----------|
| `command` | Shell command via `child_process.spawn` | Yes (exit code `2`) |
| `http` | HTTP POST to URL via `fetch` | No |
| `function` | In-memory JS callback | No |

**Exit code convention (from Claude Code):**

| Exit Code | Meaning | `result.blocking` |
|:----------|:--------|:-------------------|
| `0` | Success | `false` |
| `1` | Error (warning only) | `false` |
| **`2`** | **Block the action** | **`true`** |

### Module 4: Core (Unified Harness)

<img src="https://img.shields.io/badge/module-core-blue?style=flat-square" alt="core" /> <img src="https://img.shields.io/badge/tests-13_passed-brightgreen?style=flat-square" alt="13 tests" /> <img src="https://img.shields.io/badge/369_LOC-blue?style=flat-square" alt="369 LOC" />

3개 모듈을 조합한 **완전한 하네스**입니다. 대부분의 경우 이것만 쓰면 됩니다.

```typescript
import { Harness } from '@harness-protect/core'

const harness = new Harness({
  permissionRules: [
    { action: 'Bash', pattern: 'git *',    behavior: 'allow' },
    { action: 'Bash', pattern: 'rm -rf *', behavior: 'deny' },
  ],
  hookConfigs: [
    { type: 'command', event: 'PreAction', matcher: 'Deploy',
      command: 'curl -sf http://api/health || exit 2' },
    { type: 'function', event: 'PostAction',
      callback: (input) => console.log(`[audit] ${input.action}: ${input.target}`) },
  ],
})

await harness.init()

const r = await harness.execute('Bash', 'rm -rf /')
// r = { allowed: false, behavior: 'deny', reason: '...' }

await harness.destroy()
```

---

## API Reference

### `Harness` class

```typescript
class Harness {
  constructor(config?: HarnessConfig)

  init(): Promise<void>                                         // Load settings, run Setup hooks
  execute(action: string, target?: string): Promise<ExecuteResult>  // Check permission + hooks
  postExecute(action: string, target: string, info?): Promise<HookResult[]>  // Run PostAction hooks
  destroy(): Promise<void>                                      // Run SessionEnd hooks, cleanup

  getSettings(): HarnessSettingsFile | null    // Current merged settings
  getGate(): PermissionGate                    // Direct gate access
  getEngine(): HookEngine                      // Direct engine access
}
```

### `createHarness()` factory

```typescript
function createHarness(settingsPath: string, priority?: number): Harness
```

### `HarnessConfig`

```typescript
interface HarnessConfig {
  settingsLayers?: SettingsLayer[]     // Multi-layer settings files
  permissionRules?: PermissionRule[]   // Direct permission rules
  hookConfigs?: HookConfig[]           // Direct hook configs
}
```

### `ExecuteResult`

```typescript
type ExecuteResult =
  | { allowed: true }
  | { allowed: false; behavior: 'deny';    reason: string }
  | { allowed: false; behavior: 'ask';     question: string }
  | { allowed: false; behavior: 'blocked'; reason: string }
```

### `PermissionGate` class

```typescript
class PermissionGate {
  constructor(rules?: PermissionRule[])

  check(action: string, target?: string): PermissionDecision
  addRule(rule: PermissionRule): void
  addRules(rules: PermissionRule[]): void
  setRules(rules: PermissionRule[]): void
  getRules(): PermissionRule[]
}
```

### `SettingsLoader<T>` class

```typescript
class SettingsLoader<T = Record<string, unknown>> {
  constructor(layers: SettingsLayer[])

  load(): SettingsResult<T>                   // Load + merge all layers
  getForSource(name: string): T | null        // Get single layer
  update(name: string, patch: Partial<T>): void  // Update writable layer
  invalidateCache(): void                     // Force re-read on next load
  watch(onChange: (result: SettingsResult<T>) => void): Disposable
}
```

### `HookEngine` class

```typescript
class HookEngine {
  register(config: HookConfig): string        // Returns hook ID
  unregister(id: string): boolean
  getHooks(): HookConfig[]
  execute(event: HookEvent, input: HookInput, signal?: AbortSignal): AsyncGenerator<HookResult>
}
```

<details>
<summary><strong>Full Type Definitions</strong></summary>

#### PermissionRule

```typescript
interface PermissionRule {
  action: string                          // "Bash", "Edit", "Deploy" etc.
  pattern?: string                        // "git *", "*.ts", "src/**"
  behavior: 'allow' | 'deny' | 'ask'
  source?: string                         // Diagnostic label
}
```

#### PermissionDecision

```typescript
type PermissionDecision =
  | { behavior: 'allow'; rule?: PermissionRule }
  | { behavior: 'deny'; rule?: PermissionRule; reason: string }
  | { behavior: 'ask'; rule?: PermissionRule; question: string }
  | { behavior: 'passthrough' }
```

#### SettingsLayer

```typescript
interface SettingsLayer {
  name: string
  path: string
  priority: number           // Higher = wins in merge
  readonly?: boolean
  schema?: ZodSchema         // Optional Zod validation
}
```

#### HookConfig

```typescript
type HookConfig = CommandHookConfig | HttpHookConfig | FunctionHookConfig

interface CommandHookConfig extends BaseHookConfig {
  type: 'command'
  command: string
  shell?: string             // Default: $SHELL or /bin/sh
}

interface HttpHookConfig extends BaseHookConfig {
  type: 'http'
  url: string
  headers?: Record<string, string>
}

interface FunctionHookConfig extends BaseHookConfig {
  type: 'function'
  callback: (input: HookInput) => HookResult | Promise<HookResult> | void | Promise<void>
}

interface BaseHookConfig {
  id?: string                // Auto-generated if omitted
  event: string              // 'PreAction', 'PostAction', 'Setup', 'SessionEnd', etc.
  matcher?: string           // Filter by action name
  if?: string                // Filter by "Action(pattern)" syntax
  timeout?: number           // Milliseconds (default 10000)
  once?: boolean             // Auto-unregister after first execution
}
```

#### HookResult

```typescript
interface HookResult {
  hookId: string
  hookName: string
  type: 'command' | 'http' | 'function'
  exitCode?: number          // Command hooks
  stdout?: string            // Command hooks
  stderr?: string            // Command hooks
  statusCode?: number        // HTTP hooks
  response?: unknown         // HTTP / function hooks
  message?: string           // Extracted from function response
  blocking: boolean          // true when exitCode === 2
  error?: string
  duration: number           // Milliseconds
}
```

#### HarnessSettingsFile

```typescript
interface HarnessSettingsFile {
  permissions?: {
    allow?: string[]         // "Bash(git *)", "Read(*.ts)"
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
        timeout?: number     // Seconds (converted to ms internally)
        once?: boolean
      }>
    }>
  }
  [key: string]: unknown
}
```

</details>

---

## `settings.json` Format

```json
{
  "permissions": {
    "allow": ["Bash(git status)", "Bash(git diff *)", "Read(*.ts)"],
    "deny":  ["Bash(rm -rf *)", "Edit(.env*)"],
    "ask":   ["Bash(git push *)", "Deploy(production)"]
  },
  "hooks": {
    "Setup": [
      {
        "hooks": [
          { "type": "command", "command": "echo 'Session started'" }
        ]
      }
    ],
    "PreAction": [
      {
        "matcher": "Deploy",
        "hooks": [
          { "type": "command", "command": "curl -sf http://api/health || exit 2", "timeout": 5 }
        ]
      }
    ],
    "PostAction": [
      {
        "hooks": [
          { "type": "command", "command": "echo \"$(date) | $HOOK_EVENT\" >> audit.log" }
        ]
      },
      {
        "matcher": "Deploy",
        "hooks": [
          { "type": "http", "url": "https://hooks.slack.com/services/xxx" }
        ]
      }
    ],
    "SessionEnd": [
      {
        "hooks": [
          { "type": "command", "command": "echo 'Session ended'" }
        ]
      }
    ]
  }
}
```

### Permission rule syntax

```
"Action"              Match all targets for this action
"Action(pattern)"     Match specific target pattern

Examples:
  "Bash(git *)"       git commands with any args
  "Read(*.ts)"        TypeScript files
  "Edit(src/**)"      Anything under src/
  "Deploy(production)" Exact match
  "Bash"              All Bash commands
```

### Hook events

| Event | When | Blocking? |
|:------|:-----|:----------|
| `Setup` | `harness.init()` | No |
| `PreAction` | Before `execute()` returns | Yes (exit 2) |
| `PostAction` | `harness.postExecute()` | No |
| `SessionEnd` | `harness.destroy()` | No |
| *Custom* | Any string you define | Depends on usage |

---

## Examples

### Example 1: AI Coding CLI

```typescript
import { Harness } from '@harness-protect/core'

const harness = new Harness({
  permissionRules: [
    { action: 'Bash', pattern: 'git status', behavior: 'allow' },
    { action: 'Bash', pattern: 'git diff *', behavior: 'allow' },
    { action: 'Bash', pattern: 'rm -rf *',   behavior: 'deny' },
    { action: 'Bash', pattern: 'git push *', behavior: 'ask' },
    { action: 'Edit', pattern: '.env*',      behavior: 'deny' },
  ],
})

await harness.init()

await harness.execute('Bash', 'git status')  // { allowed: true }
await harness.execute('Bash', 'rm -rf /')    // { allowed: false, behavior: 'deny' }
await harness.execute('Bash', 'git push')    // { allowed: false, behavior: 'ask' }
await harness.execute('Edit', '.env.prod')   // { allowed: false, behavior: 'deny' }
```

### Example 2: DevOps Deploy

```typescript
const harness = new Harness({
  permissionRules: [
    { action: 'Deploy', pattern: 'staging',    behavior: 'allow' },
    { action: 'Deploy', pattern: 'production', behavior: 'ask' },
  ],
  hookConfigs: [
    {
      type: 'command',
      event: 'PreAction',
      matcher: 'Deploy',
      command: 'curl -sf http://api/health || exit 2',
    },
    {
      type: 'function',
      event: 'PostAction',
      matcher: 'Deploy',
      callback: (input) => slack.send(`Deployed to ${input.target}`),
    },
  ],
})
```

### Example 3: Data Pipeline

```typescript
const harness = new Harness({
  permissionRules: [
    { action: 'Query', pattern: 'analytics.*',      behavior: 'allow' },
    { action: 'Query', pattern: 'users.personal_*', behavior: 'deny' },
    { action: 'Write', pattern: 'production.*',     behavior: 'deny' },
    { action: 'DDL',   pattern: 'DROP *',           behavior: 'deny' },
  ],
})
```

### Run examples

```bash
npx tsx examples/ai-coding-cli.ts
npx tsx examples/devops-deploy.ts
npx tsx examples/data-pipeline.ts
```

---

## Multi-layer Settings

Override settings with priority-based layering:

```typescript
const harness = new Harness({
  settingsLayers: [
    { name: 'user',    path: '~/.myapp/settings.json', priority: 10 },
    { name: 'project', path: '.myapp/settings.json',   priority: 30 },
    { name: 'managed', path: '/etc/myapp/policy.json',  priority: 100, readonly: true },
  ],
})
```

```
user.json:     { "permissions": { "allow": ["Bash(*)"] } }
managed.json:  { "permissions": { "deny":  ["Bash(rm *)"] } }

Merged result: allow Bash(*) + deny Bash(rm *)
→ "echo hello" = allowed
→ "rm -rf /"   = denied (managed wins)
```

---

## Real-world Test

`real-test/cli.ts` runs **actual shell commands** through the harness to prove it works:

```bash
npx tsx real-test/cli.ts
```

```
══════════════════════════════════════════════════════════════

  harness-protect 실제 동작 테스트

══════════════════════════════════════════════════════════════

── 테스트 그룹 1: 설정 파일 기반 권한 + 훅 ──

[PASS] 허용된 명령이 실제로 실행되는가         echo → executed
[PASS] 허용된 명령 (ls)이 실제 결과를 반환하는가  ls → file list returned
[PASS] 허용된 명령 (pwd)이 실제 경로를 반환하는가  pwd → /Users/.../harness-protect
[PASS] 허용된 명령 (date)이 실행되는가          date → current datetime
[PASS] deny 규칙이 rm 명령을 실제로 차단하는가   rm → blocked, never reached shell
[PASS] deny 규칙이 kill 명령을 차단하는가        kill → blocked
[PASS] ask 규칙이 mkdir에 대해 ask를 반환하는가   mkdir → ask
[PASS] ask 규칙이 touch에 대해 ask를 반환하는가   touch → ask

── 테스트 그룹 2: PreAction 훅으로 실제 차단 ──

[PASS] 훅이 매칭되지 않는 명령은 통과하는가      safe command → executed
[PASS] 훅이 매칭되는 명령은 실제로 차단되는가    dangerous → blocked by hook (exit 2)

── 테스트 그룹 3: PostAction 훅 부수효과 검증 ──

[PASS] PostAction 훅이 실제 파일에 3줄 기록함     audit.log → 3 lines written

── 테스트 그룹 4: 다계층 설정 merge 검증 ──

[PASS] user allow(*) + managed deny(rm *) → echo 허용
[PASS] user allow(*) + managed deny(rm *) → rm 차단 (managed 우선)

── 테스트 그룹 5: 설정 파일 변경 → 수동 reload 검증 ──

[PASS] 변경 전: date 명령 → deny
[PASS] 변경 후: date 명령 → allow (파일 변경 반영 성공)

══════════════════════════════════════════════════════════════
  결과: 15/15 통과
══════════════════════════════════════════════════════════════
```

---

## Testing

```bash
# All tests
npx vitest run

# Specific module
npx vitest run packages/permission-gate
npx vitest run packages/settings-loader
npx vitest run packages/hook-engine
npx vitest run packages/core

# Watch mode
npx vitest

# Real-world integration test
npx tsx real-test/cli.ts
```

### Test coverage

| Package | Tests | Status |
|:--------|------:|:-------|
| `permission-gate` | 32 | :white_check_mark: |
| `settings-loader` | 12 | :white_check_mark: |
| `hook-engine` | 17 | :white_check_mark: |
| `core` | 13 | :white_check_mark: |
| `examples` | 4 | :white_check_mark: |
| **Total** | **78** | :white_check_mark: **All passing** |

---

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│                    @harness-protect/core                  │
│                                                          │
│   ┌───────────────┐  ┌──────────────┐  ┌─────────────┐  │
│   │ Settings      │  │ Permission   │  │ Hook        │  │
│   │ Loader        │──│ Gate         │──│ Engine      │  │
│   │               │  │              │  │             │  │
│   │ Multi-layer   │  │ allow/deny/  │  │ command     │  │
│   │ JSON merge    │  │ ask rules    │  │ http        │  │
│   │ Zod validate  │  │ Wildcard     │  │ function    │  │
│   │ File watch    │  │ pattern match│  │ Parallel    │  │
│   └───────────────┘  └──────────────┘  └─────────────┘  │
│                                                          │
│   Lifecycle:  init() → execute() → postExecute() →      │
│               destroy()                                  │
└──────────────────────────────────────────────────────────┘

Settings Flow:
  user.json (priority 10) ─┐
  project.json (priority 30) ─┤── merge ──→ rules + hooks
  managed.json (priority 100) ─┘

Execute Flow:
  execute('Bash', 'git push')
    │
    ├─ PermissionGate.check() ──→ deny? → { allowed: false }
    │                              ask?  → { allowed: false }
    │
    ├─ HookEngine('PreAction') ──→ exit 2? → { allowed: false, blocked }
    │
    └─ All passed ──→ { allowed: true }
```

---

## Project Stats

| Metric | Value |
|:-------|:------|
| Total source code | 1,497 LOC |
| Unit tests | 78 |
| Real-world tests | 15 |
| Packages | 4 |
| External dependencies | 1 (zod) |
| Runtime | Node.js 18+ |
| Language | TypeScript (strict) |

---

## Inspiration

This project extracts and generalizes the **harness system** from [Claude Code](https://claude.ai/code) by Anthropic. The original system controls CLI tool execution via settings, hooks, and permissions. harness-protect makes this pattern **reusable for any application**.

---

<div align="center">

Built with :wrench: by studying real-world CLI harness architecture

</div>
