import { describe, it, expect } from 'vitest'
import { parseRule } from '../src/ruleParser.js'

describe('ruleParser', () => {
  // TC-1.1
  it('parses action with wildcard pattern: Bash(git *)', () => {
    const result = parseRule('Bash(git *)')
    expect(result).toEqual({ action: 'Bash', pattern: 'git *' })
  })

  // TC-1.2
  it('parses action without pattern: Read', () => {
    const result = parseRule('Read')
    expect(result).toEqual({ action: 'Read' })
    expect(result!.pattern).toBeUndefined()
  })

  // TC-1.3
  it('parses action with glob pattern: Edit(src/**/*.ts)', () => {
    const result = parseRule('Edit(src/**/*.ts)')
    expect(result).toEqual({ action: 'Edit', pattern: 'src/**/*.ts' })
  })

  // TC-1.E1
  it('returns null for empty string', () => {
    expect(parseRule('')).toBeNull()
  })

  // TC-1.E2
  it('returns null for unclosed parenthesis: Bash(unclosed', () => {
    expect(parseRule('Bash(unclosed')).toBeNull()
  })

  // Additional edge cases
  it('returns null for whitespace-only string', () => {
    expect(parseRule('   ')).toBeNull()
  })

  it('handles escaped parentheses in pattern', () => {
    const result = parseRule('Bash(echo \\(hello\\))')
    expect(result).toEqual({ action: 'Bash', pattern: 'echo (hello)' })
  })

  it('returns null if action part is empty', () => {
    expect(parseRule('(some pattern)')).toBeNull()
  })

  it('returns null for trailing content after closing paren', () => {
    expect(parseRule('Bash(git)extra')).toBeNull()
  })

  it('handles pattern with nested escaped parens', () => {
    const result = parseRule('Run(test\\(1\\))')
    expect(result).toEqual({ action: 'Run', pattern: 'test(1)' })
  })

  it('trims leading and trailing whitespace from rule string', () => {
    const result = parseRule('  Bash(git *)  ')
    expect(result).toEqual({ action: 'Bash', pattern: 'git *' })
  })
})
