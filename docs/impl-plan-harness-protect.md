# Implementation Plan: harness-protect

> 3개 독립 모듈(Hook Engine, Settings Loader, Permission Gate)을 조합하여 어떤 앱에든 끼워넣을 수 있는 행위 제어 하네스 TypeScript 패키지
> Generated: 2026-04-05
> Project: harness-protect

---

## 1. Context (배경)

### 1.1 Why (왜 필요한가)
앱이 실행하는 행위(파일 수정, 명령 실행, API 호출 등)를 **코드 수정 없이 설정 파일만으로 제어**할 수 있는 미들웨어가 필요하다. Claude Code의 하네스 시스템(hooks, settings, permissions)을 분석한 결과, 이 패턴은 AI CLI뿐 아니라 DevOps 도구, 데이터 파이프라인, 브라우저 자동화 등 모든 "행위를 실행하는 앱"에 범용 적용 가능하다.

### 1.2 Current State (현재 상태)
- Claude Code `package/sourcemap-extracted/src/`에 하네스 코드가 존재하지만, 앱 로직과 강하게 결합되어 있음
- 독립 패키지로 떼어낸 것은 없음
- 각 앱마다 설정 로딩/권한 체크/자동화를 처음부터 구현해야 함

### 1.3 Target State (목표 상태)
- `@harness-protect/hook-engine` — 이벤트 기반 훅 실행 엔진 (독립 사용 가능)
- `@harness-protect/settings-loader` — 다계층 설정 로더 (독립 사용 가능)
- `@harness-protect/permission-gate` — 행위 허용/차단 게이트 (독립 사용 가능)
- `@harness-protect/core` — 3개를 조합한 완전한 하네스 (앱에 미들웨어로 끼워넣기)
- 외부 의존성 최소화 (zod만 peer dependency)
- 어떤 앱이든 `harness.execute('action', input)` 한 줄로 행위 제어 가능

### 1.4 Scope Boundary (범위)
- **In scope**: 3개 모듈 + 통합 코어 + 타입 시스템 + 단위/통합 테스트 + 사용 예시
- **Out of scope**: UI 컴포넌트, CLI 명령어, 플러그인 시스템, prompt/agent 훅 타입 (command/http/function만), MDM/엔터프라이즈 관리, 텔레메트리

---

## 2. Architecture Overview (아키텍처)

### 2.1 Design Diagram

```
harness-protect/
├── packages/
│   ├── hook-engine/        ← 모듈 1: 이벤트 훅 실행
│   │   └── src/
│   │       ├── types.ts          훅 타입 정의
│   │       ├── HookEngine.ts     메인 엔진 클래스
│   │       ├── matchers.ts       이벤트-훅 매칭
│   │       ├── executors/
│   │       │   ├── command.ts    셸 명령 실행기
│   │       │   ├── http.ts       HTTP POST 실행기
│   │       │   └── function.ts   인메모리 콜백 실행기
│   │       └── index.ts          public API
│   │
│   ├── settings-loader/    ← 모듈 2: 다계층 설정 로더
│   │   └── src/
│   │       ├── types.ts          설정 타입 정의
│   │       ├── SettingsLoader.ts 메인 로더 클래스
│   │       ├── parser.ts         JSON 파싱 + Zod 검증
│   │       ├── merger.ts         계층별 merge 로직
│   │       ├── watcher.ts        파일 변경 감지
│   │       └── index.ts          public API
│   │
│   ├── permission-gate/    ← 모듈 3: 행위 허용/차단
│   │   └── src/
│   │       ├── types.ts          권한 타입 정의
│   │       ├── PermissionGate.ts 메인 게이트 클래스
│   │       ├── ruleParser.ts     "Action(pattern)" 규칙 파서
│   │       ├── ruleMatcher.ts    와일드카드 패턴 매칭
│   │       └── index.ts          public API
│   │
│   └── core/               ← 통합: 3개 조합한 완전한 하네스
│       └── src/
│           ├── types.ts          통합 타입
│           ├── Harness.ts        메인 하네스 클래스
│           ├── lifecycle.ts      세션 라이프사이클
│           └── index.ts          public API
│
├── examples/               ← 적용 예시
│   ├── ai-coding-cli.ts
│   ├── devops-deploy.ts
│   └── data-pipeline.ts
│
├── package.json            ← monorepo root
├── tsconfig.json
└── vitest.config.ts

앱이 사용하는 흐름:

  ┌──────────────┐
  │  앱: 행위 요청 │  "Bash: git push origin main"
  └──────┬───────┘
         ▼
  ┌──────────────────────────────────────────┐
  │  Harness.execute(action, target, input)  │
  │                                          │
  │  1. SettingsLoader → 설정 로드 + merge   │
  │  2. PermissionGate → allow / deny / ask  │
  │  3. HookEngine → PreAction 훅 실행       │
  │     → blocking이면 중단                  │
  │  4. 앱에 실행 허가 반환                   │
  │  5. HookEngine → PostAction 훅 실행      │
  └──────────────────────────────────────────┘
```

### 2.2 Key Design Decisions

| 결정 사항 | 선택 | 근거 |
|-----------|------|------|
| 모노레포 구조 | npm workspaces | 각 모듈 독립 배포 가능 + 통합 테스트 용이 |
| 런타임 | Node.js 18+ | Bun 의존 제거, 범용성 확보 |
| 스키마 검증 | zod (peer dep) | 원본 코드와 동일, 타입 안전 |
| 테스트 | vitest | 빠르고 TypeScript 네이티브 |
| 빌드 | tsup | ESM + CJS 듀얼 출력 |
| 훅 실행 | child_process.spawn | Node.js 네이티브, 외부 의존 없음 |
| 와일드카드 매칭 | regex 기반 | 원본 shellRuleMatching.ts 패턴 차용 |
| 설정 merge | lodash-es/mergeWith 대신 자체 구현 | 외부 의존 최소화 |

### 2.3 New Files (신규 파일)

| 파일 경로 | 용도 |
|-----------|------|
| `packages/hook-engine/src/types.ts` | HookConfig, HookEvent, HookResult 타입 |
| `packages/hook-engine/src/HookEngine.ts` | 훅 등록/매칭/실행 메인 클래스 |
| `packages/hook-engine/src/matchers.ts` | 이벤트+matcher 기반 훅 필터링 |
| `packages/hook-engine/src/executors/command.ts` | child_process 기반 셸 명령 실행 |
| `packages/hook-engine/src/executors/http.ts` | fetch 기반 HTTP POST 실행 |
| `packages/hook-engine/src/executors/function.ts` | 인메모리 함수 콜백 실행 |
| `packages/hook-engine/src/index.ts` | public exports |
| `packages/settings-loader/src/types.ts` | SettingsLayer, ValidationError 타입 |
| `packages/settings-loader/src/SettingsLoader.ts` | 다계층 설정 로드/merge/캐시 |
| `packages/settings-loader/src/parser.ts` | JSON 파싱 + Zod 검증 |
| `packages/settings-loader/src/merger.ts` | 우선순위 기반 deep merge |
| `packages/settings-loader/src/watcher.ts` | fs.watch 기반 변경 감지 |
| `packages/settings-loader/src/index.ts` | public exports |
| `packages/permission-gate/src/types.ts` | PermissionRule, PermissionDecision 타입 |
| `packages/permission-gate/src/PermissionGate.ts` | 규칙 로드/매칭/판정 |
| `packages/permission-gate/src/ruleParser.ts` | "Action(pattern)" 문법 파서 |
| `packages/permission-gate/src/ruleMatcher.ts` | exact/prefix/wildcard 패턴 매칭 |
| `packages/permission-gate/src/index.ts` | public exports |
| `packages/core/src/types.ts` | HarnessConfig, ExecuteResult 통합 타입 |
| `packages/core/src/Harness.ts` | 3개 모듈 조합 메인 클래스 |
| `packages/core/src/lifecycle.ts` | init/destroy 세션 라이프사이클 |
| `packages/core/src/index.ts` | public exports |
| `examples/ai-coding-cli.ts` | AI 코딩 CLI 적용 예시 |
| `examples/devops-deploy.ts` | DevOps 배포 도구 적용 예시 |
| `examples/data-pipeline.ts` | 데이터 파이프라인 적용 예시 |

### 2.4 Modified Files (수정 파일)

없음 (신규 프로젝트)

---

## 3. Phase Dependencies (페이즈 의존성)

```
Phase 0 (프로젝트 셋업)
    │
    ├──→ Phase 1 (Permission Gate) ──┐
    ├──→ Phase 2 (Settings Loader) ──┼──→ Phase 4 (Core 통합)
    ├──→ Phase 3 (Hook Engine) ──────┘         │
    │                                          ▼
    │                                   Phase 5 (예시 + 문서)
    │
    Phase 1, 2, 3은 병렬 가능 (서로 의존 없음)
    Phase 4는 1+2+3 전부 완료 후
    Phase 5는 4 완료 후
```

---

## 4. Implementation Phases (구현 페이즈)

### Phase 0: Project Setup (프로젝트 셋업)
> 모노레포 구조, 빌드, 테스트 환경 설정
> Dependencies: 없음

#### Tasks
- [ ] `harness-protect/package.json` 생성 — npm workspaces 모노레포 root 설정
- [ ] `harness-protect/tsconfig.json` 생성 — TypeScript base config (strict, ESM target)
- [ ] `harness-protect/vitest.config.ts` 생성 — vitest workspace 설정
- [ ] `packages/hook-engine/package.json` 생성 — name: `@harness-protect/hook-engine`
- [ ] `packages/settings-loader/package.json` 생성 — name: `@harness-protect/settings-loader`, peerDep: zod
- [ ] `packages/permission-gate/package.json` 생성 — name: `@harness-protect/permission-gate`
- [ ] `packages/core/package.json` 생성 — name: `@harness-protect/core`, 3개 모듈 의존

#### Success Criteria
- `npm install` 에러 없이 완료
- `npx tsc --noEmit` 에러 없이 완료
- `npx vitest run` 실행 가능 (테스트 0건이어도 OK)

#### Test Cases
- [ ] TC-0.1: `npm install` 성공, node_modules 생성됨
- [ ] TC-0.2: 각 packages/ 하위에서 `import` 경로 해석 정상 확인
- [ ] TC-0.E1: tsconfig paths 오류 시 컴파일 실패 메시지 확인

#### Testing Instructions
```bash
cd /Users/hwanchoi/projects/claude-code/harness-protect
npm install
npx tsc --noEmit
npx vitest run
```

**테스트 실패 시 워크플로우:**
1. 에러 출력 분석 → package.json/tsconfig.json 설정 수정
2. 재설치 → 재컴파일 → 재테스트
3. **모든 테스트가 통과할 때까지 다음 Phase 진행 금지**

---

### Phase 1: Permission Gate (행위 허용/차단 게이트)
> 규칙 파서 + 와일드카드 매처 + 판정 엔진
> Dependencies: Phase 0

#### Tasks
- [ ] `packages/permission-gate/src/types.ts` — `PermissionBehavior`, `PermissionRule`, `PermissionCheck`, `PermissionDecision` 타입 정의
- [ ] `packages/permission-gate/src/ruleParser.ts` — `parseRule("Bash(git *)")` → `{ action: "Bash", pattern: "git *" }` 파서 구현. 원본 `permissionRuleParser.ts`의 escape/unescape 로직 차용
- [ ] `packages/permission-gate/src/ruleMatcher.ts` — exact/prefix(`git:*`)/wildcard(`git *`) 3종 매칭 구현. 원본 `shellRuleMatching.ts`의 `matchWildcardPattern()` 로직 차용
- [ ] `packages/permission-gate/src/PermissionGate.ts` — `PermissionGate` 클래스 구현: `constructor(rules)`, `check(action, target)` → deny 우선 → ask → allow → passthrough 순서 판정
- [ ] `packages/permission-gate/src/index.ts` — public API export
- [ ] `packages/permission-gate/__tests__/ruleParser.test.ts` — 파서 단위 테스트
- [ ] `packages/permission-gate/__tests__/PermissionGate.test.ts` — 게이트 통합 테스트

#### Success Criteria
- `parseRule("Bash(git push *)")` → `{ action: "Bash", pattern: "git push *" }` 정확히 반환
- `matchWildcard("git *", "git push origin main")` → `true`
- deny 규칙이 allow보다 항상 우선
- 매칭되는 규칙 없으면 `{ behavior: 'passthrough' }` 반환

#### Test Cases
- [ ] TC-1.1: `parseRule("Bash(git *)")` → action: "Bash", pattern: "git *"
- [ ] TC-1.2: `parseRule("Read")` → action: "Read", pattern: undefined (전체 도구 매칭)
- [ ] TC-1.3: `parseRule("Edit(src/**/*.ts)")` → action: "Edit", pattern: "src/**/*.ts"
- [ ] TC-1.4: `matchWildcard("git *", "git status")` → true
- [ ] TC-1.5: `matchWildcard("git *", "npm install")` → false
- [ ] TC-1.6: `matchWildcard("git push *", "git push")` → true (trailing wildcard 허용)
- [ ] TC-1.7: deny `Bash(rm -rf *)` + allow `Bash(*)` → `Bash: rm -rf /` → deny (deny 우선)
- [ ] TC-1.8: ask `Bash(git push *)` → `Bash: git push origin main` → ask
- [ ] TC-1.9: allow `Read(*.ts)` → `Read: src/main.ts` → allow
- [ ] TC-1.10: 규칙 없음 → `Deploy: staging` → passthrough
- [ ] TC-1.E1: `parseRule("")` → 에러 또는 null
- [ ] TC-1.E2: `parseRule("Bash(unclosed")` → 에러 처리

#### Testing Instructions
```bash
cd /Users/hwanchoi/projects/claude-code/harness-protect
npx vitest run packages/permission-gate
```

**테스트 실패 시 워크플로우:**
1. 에러 출력 분석 → ruleParser/ruleMatcher/PermissionGate 수정
2. 원본 `shellRuleMatching.ts` 로직 재확인
3. **모든 테스트가 통과할 때까지 다음 Phase 진행 금지**

---

### Phase 2: Settings Loader (다계층 설정 로더)
> JSON 파싱 + Zod 검증 + 우선순위 merge + 캐시 + 파일 감시
> Dependencies: Phase 0

#### Tasks
- [ ] `packages/settings-loader/src/types.ts` — `SettingsLayer`, `SettingsResult`, `ValidationError` 타입 정의
- [ ] `packages/settings-loader/src/parser.ts` — `parseSettingsFile(path, schema?)` 구현: JSON 읽기 → Zod 검증 → 결과/에러 반환. 원본 `settings.ts:parseSettingsFile()` 참고
- [ ] `packages/settings-loader/src/merger.ts` — `mergeSettings(layers[])` 구현: priority 순 정렬 → deep merge (배열은 replace, 객체는 recursive merge). 원본 `settingsMergeCustomizer` 참고
- [ ] `packages/settings-loader/src/watcher.ts` — `watchSettings(paths[], onChange)` 구현: `fs.watch` 기반, debounce 300ms, Disposable 반환
- [ ] `packages/settings-loader/src/SettingsLoader.ts` — `SettingsLoader` 클래스 구현: `constructor(layers[])`, `load()`, `getForSource(name)`, `update(name, patch)`, `watch(cb)`, `invalidateCache()`
- [ ] `packages/settings-loader/src/index.ts` — public API export
- [ ] `packages/settings-loader/__tests__/SettingsLoader.test.ts` — 로더 통합 테스트 (tmpdir에 실제 JSON 파일 생성해서 테스트)

#### Success Criteria
- 3개 계층 (user/project/managed) JSON 파일 → `load()` → 올바른 merge 결과
- managed(priority 높음)가 user(priority 낮음) 값을 override
- Zod 스키마 실패 시 에러 수집 + 나머지 계층은 정상 로드
- 존재하지 않는 파일은 skip (에러 아님)
- `getForSource('managed')` → 해당 계층만 반환

#### Test Cases
- [ ] TC-2.1: 단일 계층 로드 — `{ theme: "dark" }` 파일 → `load()` → `{ merged: { theme: "dark" } }`
- [ ] TC-2.2: 2계층 merge — user `{ a: 1, b: 2 }` + project `{ b: 3, c: 4 }` (project 우선) → `{ a: 1, b: 3, c: 4 }`
- [ ] TC-2.3: 3계층 override — user `{ mode: "dev" }` + project `{ mode: "staging" }` + managed `{ mode: "prod" }` → `{ mode: "prod" }`
- [ ] TC-2.4: 배열은 replace — user `{ allow: ["a"] }` + project `{ allow: ["b"] }` → `{ allow: ["b"] }`
- [ ] TC-2.5: 깊은 객체 merge — user `{ hooks: { pre: [...] } }` + project `{ hooks: { post: [...] } }` → `{ hooks: { pre: [...], post: [...] } }`
- [ ] TC-2.6: `getForSource("user")` → user 계층만 반환
- [ ] TC-2.7: `update("user", { theme: "light" })` → 파일에 반영 + 캐시 무효화
- [ ] TC-2.E1: 파일 없음 → skip, 에러 없이 나머지 계층 로드
- [ ] TC-2.E2: 잘못된 JSON → `errors[]`에 수집, 해당 계층 null
- [ ] TC-2.E3: Zod 검증 실패 → `errors[]`에 상세 에러, 해당 계층 null

#### Testing Instructions
```bash
cd /Users/hwanchoi/projects/claude-code/harness-protect
npx vitest run packages/settings-loader
```

**테스트 실패 시 워크플로우:**
1. 에러 출력 분석 → parser/merger/SettingsLoader 수정
2. 원본 `settings.ts`의 merge 로직 재확인
3. **모든 테스트가 통과할 때까지 다음 Phase 진행 금지**

---

### Phase 3: Hook Engine (이벤트 훅 실행 엔진)
> 훅 등록 + 이벤트 매칭 + command/http/function 실행 + 결과 수집
> Dependencies: Phase 0

#### Tasks
- [ ] `packages/hook-engine/src/types.ts` — `HookEvent`, `HookConfig`, `HookResult`, `HookInput`, `ExecutorType` 타입 정의
- [ ] `packages/hook-engine/src/executors/command.ts` — `executeCommand(command, env, timeout, signal)` 구현: `child_process.spawn` 기반, stdout/stderr 캡처, exit code 반환, timeout 지원
- [ ] `packages/hook-engine/src/executors/http.ts` — `executeHttp(url, input, headers, timeout, signal)` 구현: `fetch()` 기반, POST JSON, 응답 파싱
- [ ] `packages/hook-engine/src/executors/function.ts` — `executeFunction(callback, input, timeout)` 구현: 인메모리 콜백 실행, Promise 지원
- [ ] `packages/hook-engine/src/matchers.ts` — `getMatchingHooks(hooks[], event, matcher?)` 구현: event 일치 + matcher 문자열 매칭 + if 조건 필터링
- [ ] `packages/hook-engine/src/HookEngine.ts` — `HookEngine` 클래스 구현: `register(config)`, `unregister(id)`, `execute(event, input)` (AsyncGenerator), exit code 2 → blocking 판정
- [ ] `packages/hook-engine/src/index.ts` — public API export
- [ ] `packages/hook-engine/__tests__/HookEngine.test.ts` — 엔진 통합 테스트

#### Success Criteria
- command 훅: `echo "hello"` → `{ stdout: "hello\n", exitCode: 0, blocking: false }`
- command 훅: `exit 2` → `{ exitCode: 2, blocking: true }`
- http 훅: mock 서버에 POST → 응답 수집
- function 훅: `(input) => ({ message: "injected" })` → 결과 수집
- matcher 필터: event "PreAction" + matcher "Deploy" → Deploy 매칭 훅만 실행
- if 조건: `if: "Bash(git *)"` → `action: "Bash", target: "npm install"` → skip
- timeout: 1초 timeout + `sleep 10` → timeout 에러
- 여러 훅 병렬 실행 → 모든 결과 수집

#### Test Cases
- [ ] TC-3.1: command 훅 `echo "ok"` → exitCode 0, stdout "ok\n", blocking false
- [ ] TC-3.2: command 훅 `exit 2` → exitCode 2, blocking true
- [ ] TC-3.3: command 훅 `exit 1` → exitCode 1, blocking false (2만 blocking)
- [ ] TC-3.4: function 훅 `() => ({ message: "hi" })` → message "hi"
- [ ] TC-3.5: function 훅 async `async () => ({ data: 42 })` → data 42
- [ ] TC-3.6: matcher "Deploy" → event "PreAction" + matcher "Deploy" 훅만 실행
- [ ] TC-3.7: matcher 없음 → event "PreAction" 매칭 훅 전부 실행
- [ ] TC-3.8: if 조건 매칭 → 실행됨
- [ ] TC-3.9: if 조건 불일치 → skip
- [ ] TC-3.10: timeout 1초 + `sleep 10` → timeout 에러 결과
- [ ] TC-3.11: 3개 훅 병렬 → 3개 결과 모두 수집
- [ ] TC-3.12: `register()` → `unregister(id)` → 해당 훅 더 이상 실행 안 됨
- [ ] TC-3.E1: command 실행 불가 (`nonexistent-binary`) → 에러 결과 수집, 크래시 없음
- [ ] TC-3.E2: http 훅 + 네트워크 실패 → 에러 결과 수집, 크래시 없음

#### Testing Instructions
```bash
cd /Users/hwanchoi/projects/claude-code/harness-protect
npx vitest run packages/hook-engine
```

**테스트 실패 시 워크플로우:**
1. 에러 출력 분석 → executor/matcher/HookEngine 수정
2. 원본 `hooks.ts`의 executeHooks/exit code 2 로직 재확인
3. **모든 테스트가 통과할 때까지 다음 Phase 진행 금지**

---

### Phase 4: Core — 3개 모듈 통합 하네스
> Settings → Permission → Hook 파이프라인 조합
> Dependencies: Phase 1, Phase 2, Phase 3

#### Tasks
- [ ] `packages/core/src/types.ts` — `HarnessConfig`, `ExecuteOptions`, `ExecuteResult`, `ActionContext` 통합 타입 정의
- [ ] `packages/core/src/lifecycle.ts` — `init(config)` (설정 로드 + 훅 엔진 초기화 + Setup 훅 실행), `destroy()` (SessionEnd 훅 실행 + watcher 해제)
- [ ] `packages/core/src/Harness.ts` — 메인 `Harness` 클래스 구현:
  - `constructor(config: HarnessConfig)` — 3개 모듈 인스턴스 생성
  - `async init()` — lifecycle.init 호출
  - `async execute(action, target, input?)` — 핵심 파이프라인:
    1. PermissionGate.check(action, target) → deny면 즉시 반환
    2. HookEngine.execute("PreAction", { action, target }) → blocking이면 즉시 반환
    3. `{ allowed: true }` 반환
    4. 앱이 실제 행위 실행 후 `harness.postExecute(action, target, result)` 호출
    5. HookEngine.execute("PostAction", { action, target, result })
  - `async postExecute(action, target, result)` — PostAction 훅 실행
  - `getSettings()` — 현재 merged 설정 반환
  - `async destroy()` — lifecycle.destroy 호출
- [ ] `packages/core/src/index.ts` — public API export: `Harness`, `createHarness(configPath)` 팩토리
- [ ] `packages/core/__tests__/Harness.test.ts` — 통합 테스트 (tmpdir에 settings.json + 훅 스크립트 생성)

#### Success Criteria
- `harness.execute("Bash", "rm -rf /")` → deny 규칙에 의해 `{ allowed: false, reason: "denied by rule" }`
- `harness.execute("Bash", "git status")` → allow 규칙 + PreAction 훅 통과 → `{ allowed: true }`
- `harness.execute("Deploy", "production")` → ask 규칙 → `{ allowed: false, behavior: "ask", question: "..." }`
- PreAction 훅 exit code 2 → `{ allowed: false, reason: "blocked by hook" }`
- PostAction 훅 실행 확인 (부수효과 검증)
- 설정 파일 변경 → `harness.getSettings()` 반영됨

#### Test Cases
- [ ] TC-4.1: deny 규칙 → execute → `{ allowed: false, behavior: "deny" }`
- [ ] TC-4.2: allow 규칙 + 훅 없음 → execute → `{ allowed: true }`
- [ ] TC-4.3: allow 규칙 + PreAction 훅 blocking → execute → `{ allowed: false, reason: "blocked by hook" }`
- [ ] TC-4.4: allow 규칙 + PreAction 훅 통과 → execute → `{ allowed: true }` + PostAction 훅 실행됨
- [ ] TC-4.5: ask 규칙 → execute → `{ allowed: false, behavior: "ask" }`
- [ ] TC-4.6: 규칙 없음 (passthrough) → execute → `{ allowed: true }`
- [ ] TC-4.7: init() → Setup 훅 실행됨
- [ ] TC-4.8: destroy() → SessionEnd 훅 실행됨
- [ ] TC-4.9: settings.json에서 설정 로드 → permission + hooks 자동 구성
- [ ] TC-4.E1: settings.json 없음 → 기본값으로 동작 (모든 행위 허용)
- [ ] TC-4.E2: 잘못된 settings.json → 에러 로그 + 기본값으로 fallback

#### Testing Instructions
```bash
cd /Users/hwanchoi/projects/claude-code/harness-protect
npx vitest run packages/core
```

**테스트 실패 시 워크플로우:**
1. 에러 출력 분석 → Harness/lifecycle 수정
2. 3개 모듈 간 타입 호환성 재확인
3. **모든 테스트가 통과할 때까지 다음 Phase 진행 금지**

---

### Phase 5: Examples + 최종 검증
> 3가지 적용 예시 + E2E 테스트
> Dependencies: Phase 4

#### Tasks
- [ ] `examples/ai-coding-cli.ts` — AI 코딩 CLI 예시: Bash/Edit/Read 권한 규칙, PreToolUse/PostToolUse 훅, settings.json 기반 설정
- [ ] `examples/devops-deploy.ts` — DevOps 배포 예시: Deploy/Rollback 권한, 헬스체크 PreAction 훅, Slack 알림 PostAction 훅
- [ ] `examples/data-pipeline.ts` — 데이터 파이프라인 예시: Query/Write/DDL 권한, 감사 로그 PostAction 훅
- [ ] `examples/__tests__/examples.test.ts` — 예시 코드가 에러 없이 실행되는지 E2E 테스트
- [ ] root `README.md` 작성 — 설치, 빠른 시작, 모듈별 API, 설정 파일 형식 문서

#### Success Criteria
- 3개 예시 모두 `npx tsx examples/[name].ts` 에러 없이 실행
- 각 예시에서 allow/deny/ask/hook blocking이 동작하는 것 확인
- README에 복붙 가능한 빠른 시작 코드 포함

#### Test Cases
- [ ] TC-5.1: ai-coding-cli 예시 — `Bash: git status` → allow, `Bash: rm -rf /` → deny
- [ ] TC-5.2: devops-deploy 예시 — `Deploy: staging` → allow, `Deploy: production` → ask
- [ ] TC-5.3: data-pipeline 예시 — `Query: analytics.events` → allow, `DDL: DROP TABLE` → deny
- [ ] TC-5.E1: 설정 파일 없이 예시 실행 → 기본값으로 동작

#### Testing Instructions
```bash
cd /Users/hwanchoi/projects/claude-code/harness-protect
npx vitest run examples
npx tsx examples/ai-coding-cli.ts
npx tsx examples/devops-deploy.ts
npx tsx examples/data-pipeline.ts
```

**테스트 실패 시 워크플로우:**
1. 예시 코드의 import 경로, 타입 확인
2. 모듈 API 변경 시 예시 코드 업데이트
3. **모든 테스트가 통과할 때까지 완료 선언 금지**

---

## 5. Integration & Verification (통합 검증)

### 5.1 Integration Test Plan (통합 테스트)
- [ ] E2E-1: settings.json → PermissionGate 규칙 로드 → HookEngine 훅 로드 → execute() 전체 파이프라인
- [ ] E2E-2: 설정 변경 → watcher 감지 → 규칙/훅 자동 갱신 → 다음 execute()에 반영
- [ ] E2E-3: init() → Setup 훅 실행 → 여러 execute() 호출 → destroy() → SessionEnd 훅 실행
- [ ] E2E-4: 3개 모듈 독립 사용 — HookEngine만, SettingsLoader만, PermissionGate만 사용 시 정상 동작

### 5.2 Manual Verification Steps (수동 검증)
1. `npm install` → 에러 없음
2. `npx tsc --noEmit` → 타입 에러 없음
3. `npx vitest run` → 전체 테스트 통과
4. `npx tsx examples/ai-coding-cli.ts` → 콘솔 출력으로 allow/deny/hook 동작 확인
5. 각 모듈 단독 import 가능 확인: `import { HookEngine } from '@harness-protect/hook-engine'`

### 5.3 Rollback Strategy (롤백 전략)
- 신규 프로젝트이므로 `harness-protect/` 디렉토리 삭제가 곧 롤백
- Phase별 독립 커밋 → 특정 Phase만 revert 가능

---

## 6. Edge Cases & Risks (엣지 케이스 및 위험)

| 위험 요소 | 영향도 | 완화 방안 |
|-----------|--------|-----------|
| command 훅 무한 실행 (무한루프 스크립트) | 높음 | 기본 timeout 10초, 사용자 설정 가능 |
| settings.json 동시 수정 (race condition) | 중간 | 파일 읽기 시 캐시 + invalidate, 원자적 쓰기 |
| 와일드카드 패턴 ReDoS | 중간 | 원본 regex 로직 차용, 패턴 길이 제한 |
| Windows 셸 호환성 | 낮음 | 1차에서는 Unix(bash) 전용, 추후 PowerShell 지원 |
| 훅 실행 중 프로세스 종료 | 중간 | AbortController 기반 cleanup, SIGTERM 전파 |
| zod 버전 불일치 (peer dep) | 낮음 | peerDependencies에 `"zod": ">=3.0.0"` 범위 지정 |

---

## 7. Execution Rules (실행 규칙)

1. **독립 모듈**: 각 Phase는 독립적으로 구현하고 테스트한다
2. **완료 조건**: 모든 태스크 체크박스 체크 + 모든 테스트 통과
3. **테스트 실패 워크플로우**: 에러 분석 → 근본 원인 수정 → 재테스트 → 통과 후에만 다음 Phase 진행
4. **Phase 완료 기록**: 체크박스를 체크하여 이 문서에 진행 상황 기록
5. **병렬 실행**: Phase 1, 2, 3은 동시 진행 가능
6. **변경 금지 영역**: `package/`, `claude-code-main/` 폴더는 읽기 전용 참조만
7. **원본 참조**: 구현 시 `package/sourcemap-extracted/src/`의 원본 로직을 참고하되, Bun/앱 의존 코드는 제거하고 순수 Node.js로 재작성
