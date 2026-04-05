import { describe, it, expect } from 'vitest'
import { Harness } from '../../packages/core/src/index.js'
import type { PermissionRule } from '../../packages/core/src/index.js'

describe('Example: AI Coding CLI', () => {
  it('TC-5.1: git status → allow, rm -rf → deny', async () => {
    const rules: PermissionRule[] = [
      { action: 'Bash', pattern: 'git status', behavior: 'allow' },
      { action: 'Bash', pattern: 'rm -rf *', behavior: 'deny' },
    ]
    const harness = new Harness({ permissionRules: rules })
    await harness.init()

    const r1 = await harness.execute('Bash', 'git status')
    expect(r1.allowed).toBe(true)

    const r2 = await harness.execute('Bash', 'rm -rf /')
    expect(r2.allowed).toBe(false)
    if (!r2.allowed) expect(r2.behavior).toBe('deny')

    await harness.destroy()
  })
})

describe('Example: DevOps Deploy', () => {
  it('TC-5.2: staging → allow, production → ask', async () => {
    const rules: PermissionRule[] = [
      { action: 'Deploy', pattern: 'staging', behavior: 'allow' },
      { action: 'Deploy', pattern: 'production', behavior: 'ask' },
    ]
    const harness = new Harness({ permissionRules: rules })
    await harness.init()

    const r1 = await harness.execute('Deploy', 'staging')
    expect(r1.allowed).toBe(true)

    const r2 = await harness.execute('Deploy', 'production')
    expect(r2.allowed).toBe(false)
    if (!r2.allowed) expect(r2.behavior).toBe('ask')

    await harness.destroy()
  })
})

describe('Example: Data Pipeline', () => {
  it('TC-5.3: analytics → allow, DROP TABLE → deny', async () => {
    const rules: PermissionRule[] = [
      { action: 'Query', pattern: 'analytics.*', behavior: 'allow' },
      { action: 'DDL', pattern: 'DROP *', behavior: 'deny' },
    ]
    const harness = new Harness({ permissionRules: rules })
    await harness.init()

    const r1 = await harness.execute('Query', 'analytics.events')
    expect(r1.allowed).toBe(true)

    const r2 = await harness.execute('DDL', 'DROP TABLE users')
    expect(r2.allowed).toBe(false)
    if (!r2.allowed) expect(r2.behavior).toBe('deny')

    await harness.destroy()
  })
})

describe('Example: No settings', () => {
  it('TC-5.E1: no config → everything allowed', async () => {
    const harness = new Harness()
    await harness.init()

    const r = await harness.execute('Anything', 'whatever')
    expect(r.allowed).toBe(true)

    await harness.destroy()
  })
})
