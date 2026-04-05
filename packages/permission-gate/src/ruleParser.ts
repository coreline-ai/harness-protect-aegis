/**
 * Parse a permission rule string like "Bash(git *)" into its components.
 *
 * Supported formats:
 *   "Bash(git *)"        -> { action: "Bash", pattern: "git *" }
 *   "Read"               -> { action: "Read", pattern: undefined }
 *   "Edit(src/**\/*.ts)"  -> { action: "Edit", pattern: "src/**\/*.ts" }
 *
 * Escaped parentheses (\( and \)) inside the pattern are unescaped.
 * Returns null for empty or malformed input.
 */
export function parseRule(
  ruleString: string,
): { action: string; pattern?: string } | null {
  if (!ruleString || typeof ruleString !== 'string') {
    return null
  }

  const trimmed = ruleString.trim()
  if (trimmed.length === 0) {
    return null
  }

  // Find the first unescaped opening parenthesis
  const openIndex = findUnescaped(trimmed, '(')

  if (openIndex === -1) {
    // No parenthesis — the whole string is the action name
    // Validate: action must be non-empty and contain no unescaped parens
    if (trimmed.length === 0) {
      return null
    }
    return { action: trimmed }
  }

  // There is an opening paren — find the matching closing paren
  const closeIndex = findUnescaped(trimmed, ')', openIndex + 1)

  if (closeIndex === -1) {
    // Unclosed parenthesis — invalid
    return null
  }

  // The closing paren should be the last meaningful character
  if (closeIndex !== trimmed.length - 1) {
    return null
  }

  const action = trimmed.slice(0, openIndex)
  if (action.length === 0) {
    return null
  }

  const rawPattern = trimmed.slice(openIndex + 1, closeIndex)

  // Unescape \( and \) in the pattern
  const pattern = rawPattern.replace(/\\\(/g, '(').replace(/\\\)/g, ')')

  return { action, pattern: pattern.length > 0 ? pattern : undefined }
}

/**
 * Find the index of the first unescaped occurrence of `char` in `str`,
 * starting from `startIndex`.
 */
function findUnescaped(str: string, char: string, startIndex = 0): number {
  for (let i = startIndex; i < str.length; i++) {
    if (str[i] === '\\') {
      // Skip next character (it's escaped)
      i++
      continue
    }
    if (str[i] === char) {
      return i
    }
  }
  return -1
}
