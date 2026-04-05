import { describe, it, expect } from 'vitest'
import { PermissionGate } from '../src/PermissionGate.js'
import { matchPattern } from '../src/ruleMatcher.js'
import type { PermissionRule } from '../src/types.js'

describe('PermissionGate', () => {
  it('deny wins over allow when both match', () => {
    const gate = new PermissionGate([
      { action: 'Bash', pattern: 'rm -rf *', behavior: 'deny' },
      { action: 'Bash', pattern: '*', behavior: 'allow' },
    ])

    const result = gate.check('Bash', 'rm -rf /')
    expect(result.behavior).toBe('deny')
  })

  it('returns ask when ask rule matches', () => {
    const gate = new PermissionGate([
      { action: 'Bash', pattern: 'git push *', behavior: 'ask' },
    ])

    const result = gate.check('Bash', 'git push origin main')
    expect(result.behavior).toBe('ask')
  })

  it('returns allow when allow rule matches', () => {
    const gate = new PermissionGate([
      { action: 'Read', pattern: '*.ts', behavior: 'allow' },
    ])

    const result = gate.check('Read', 'src/main.ts')
    expect(result.behavior).toBe('allow')
  })

  it('returns passthrough when no rules exist', () => {
    const gate = new PermissionGate()

    const result = gate.check('Deploy', 'staging')
    expect(result.behavior).toBe('passthrough')
  })

  it('returns passthrough when no rules match the action', () => {
    const gate = new PermissionGate([
      { action: 'Bash', behavior: 'allow' },
    ])

    const result = gate.check('Deploy', 'staging')
    expect(result.behavior).toBe('passthrough')
  })

  it('rule without pattern matches all targets for that action', () => {
    const gate = new PermissionGate([
      { action: 'Bash', behavior: 'deny' },
    ])

    const result = gate.check('Bash', 'anything at all')
    expect(result.behavior).toBe('deny')
  })

  it('deny > ask > allow priority ordering', () => {
    const gate = new PermissionGate([
      { action: 'Bash', pattern: 'git *', behavior: 'allow' },
      { action: 'Bash', pattern: 'git *', behavior: 'ask' },
      { action: 'Bash', pattern: 'git *', behavior: 'deny' },
    ])

    const result = gate.check('Bash', 'git status')
    expect(result.behavior).toBe('deny')
  })

  it('ask wins over allow', () => {
    const gate = new PermissionGate([
      { action: 'Bash', pattern: 'git *', behavior: 'allow' },
      { action: 'Bash', pattern: 'git *', behavior: 'ask' },
    ])

    const result = gate.check('Bash', 'git status')
    expect(result.behavior).toBe('ask')
  })

  it('addRule appends a rule', () => {
    const gate = new PermissionGate()
    gate.addRule({ action: 'Bash', behavior: 'deny' })
    expect(gate.getRules()).toHaveLength(1)

    const result = gate.check('Bash', 'ls')
    expect(result.behavior).toBe('deny')
  })

  it('addRules appends multiple rules', () => {
    const gate = new PermissionGate()
    gate.addRules([
      { action: 'Bash', behavior: 'deny' },
      { action: 'Read', behavior: 'allow' },
    ])
    expect(gate.getRules()).toHaveLength(2)
  })

  it('setRules replaces all rules', () => {
    const gate = new PermissionGate([
      { action: 'Bash', behavior: 'deny' },
      { action: 'Read', behavior: 'allow' },
    ])
    gate.setRules([{ action: 'Edit', behavior: 'ask' }])
    expect(gate.getRules()).toHaveLength(1)
    expect(gate.getRules()[0].action).toBe('Edit')
  })

  it('check returns decision with rule reference', () => {
    const rule: PermissionRule = {
      action: 'Bash',
      pattern: 'git *',
      behavior: 'deny',
      source: 'test',
    }
    const gate = new PermissionGate([rule])

    const result = gate.check('Bash', 'git push')
    expect(result.behavior).toBe('deny')
    if (result.behavior === 'deny') {
      expect(result.rule).toEqual(rule)
      expect(result.reason).toContain('denied')
    }
  })
})

describe('matchPattern', () => {
  it('wildcard: "git *" matches "git status"', () => {
    expect(matchPattern('git *', 'git status')).toBe(true)
  })

  it('wildcard: "git *" does NOT match "npm install"', () => {
    expect(matchPattern('git *', 'npm install')).toBe(false)
  })

  it('trailing wildcard: "git *" matches bare "git"', () => {
    expect(matchPattern('git *', 'git')).toBe(true)
  })

  it('exact match', () => {
    expect(matchPattern('git status', 'git status')).toBe(true)
    expect(matchPattern('git status', 'git push')).toBe(false)
  })

  it('prefix match with :* syntax', () => {
    expect(matchPattern('git:*', 'git')).toBe(true)
    expect(matchPattern('git:*', 'git status')).toBe(true)
    expect(matchPattern('git:*', 'git push origin main')).toBe(true)
    expect(matchPattern('git:*', 'npm install')).toBe(false)
  })

  it('escaped asterisk matches literal *', () => {
    expect(matchPattern('echo \\*', 'echo *')).toBe(true)
    expect(matchPattern('echo \\*', 'echo hello')).toBe(false)
  })

  it('glob-like pattern with *', () => {
    expect(matchPattern('*.ts', 'src/main.ts')).toBe(true)
    expect(matchPattern('*.ts', 'src/main.js')).toBe(false)
  })

  it('multiple wildcards', () => {
    expect(matchPattern('src/*/*.ts', 'src/lib/utils.ts')).toBe(true)
    expect(matchPattern('src/*/*.ts', 'src/lib/utils.js')).toBe(false)
  })

  it('empty pattern matches empty target', () => {
    expect(matchPattern('', '')).toBe(true)
    expect(matchPattern('', 'something')).toBe(false)
  })
})
