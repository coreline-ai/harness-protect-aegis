/**
 * Match a permission pattern against a target string.
 *
 * Matching modes:
 *   - Exact match:   "git status" matches only "git status"
 *   - Prefix match:  "git:*" matches "git", "git status", "git push origin main"
 *     (legacy colon-star syntax — the colon+star is stripped and the rest is a prefix)
 *   - Wildcard match: "git *" matches "git status", "git push origin main"
 *     When the pattern ends with " *" (space + wildcard) and that is the only wildcard,
 *     the trailing space+args are optional, so "git *" also matches bare "git".
 *
 * Escape sequences:
 *   \* — literal asterisk
 *   \\ — literal backslash
 *
 * Matching is case-sensitive.
 */
export function matchPattern(pattern: string, target: string): boolean {
  if (pattern.length === 0) {
    return target.length === 0
  }

  // ── Legacy prefix syntax: "git:*" ──
  if (pattern.endsWith(':*')) {
    const prefix = pattern.slice(0, -2)
    return target === prefix || target.startsWith(prefix)
  }

  // ── Check if pattern contains unescaped wildcards ──
  if (!hasUnescapedWildcard(pattern)) {
    // No wildcards — exact match (unescape first)
    return unescape(pattern) === target
  }

  // ── Trailing " *" optimisation ──
  // If the only unescaped wildcard is a trailing " *", make the space+args optional.
  const trailingSpaceWildcard = endsWithTrailingSpaceWildcard(pattern)
  if (trailingSpaceWildcard) {
    const base = unescape(pattern.slice(0, -2)) // strip " *"
    if (!hasUnescapedWildcard(pattern.slice(0, -2))) {
      // The trailing " *" is the ONLY wildcard
      // Match: exact base, or base + space + anything
      return target === base || target.startsWith(base + ' ')
    }
  }

  // ── General wildcard matching via regex ──
  const regex = patternToRegex(pattern)
  return regex.test(target)
}

// ────────────────────────────── helpers ──────────────────────────────

function hasUnescapedWildcard(pattern: string): boolean {
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === '\\') {
      i++ // skip escaped char
      continue
    }
    if (pattern[i] === '*') {
      return true
    }
  }
  return false
}

/**
 * Check if the pattern ends with an unescaped ` *` (space + asterisk).
 */
function endsWithTrailingSpaceWildcard(pattern: string): boolean {
  if (pattern.length < 2) return false
  if (pattern[pattern.length - 1] !== '*') return false
  if (pattern[pattern.length - 2] !== ' ') return false
  // Make sure the * is not escaped
  const backslashes = countTrailingBackslashes(pattern, pattern.length - 2)
  return backslashes % 2 === 0
}

function countTrailingBackslashes(str: string, beforeIndex: number): number {
  let count = 0
  let i = beforeIndex - 1
  while (i >= 0 && str[i] === '\\') {
    count++
    i--
  }
  return count
}

/**
 * Unescape `\*` → `*` and `\\` → `\`.
 */
function unescape(s: string): string {
  let result = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      result += s[i + 1]
      i++
    } else {
      result += s[i]
    }
  }
  return result
}

/**
 * Convert a wildcard pattern to a RegExp.
 * Unescaped `*` becomes `.*`, everything else is escaped for regex.
 */
function patternToRegex(pattern: string): RegExp {
  let regex = '^'
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === '\\' && i + 1 < pattern.length) {
      // Escaped character — emit literal
      regex += escapeRegex(pattern[i + 1])
      i++
    } else if (pattern[i] === '*') {
      regex += '.*'
    } else {
      regex += escapeRegex(pattern[i])
    }
  }
  regex += '$'
  return new RegExp(regex)
}

function escapeRegex(char: string): string {
  return char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
