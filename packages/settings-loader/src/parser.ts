import fs from 'node:fs'
import type { ZodSchema } from 'zod'
import type { ValidationError } from './types.js'

export interface ParseResult<T = Record<string, unknown>> {
  settings: T | null
  errors: ValidationError[]
}

export function parseSettingsFile<T = Record<string, unknown>>(
  path: string,
  layerName: string,
  schema?: ZodSchema,
): ParseResult<T> {
  let raw: string
  try {
    raw = fs.readFileSync(path, 'utf-8')
  } catch (err: unknown) {
    if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { settings: null, errors: [] }
    }
    return {
      settings: null,
      errors: [{ layer: layerName, path, message: `Read error: ${String(err)}` }],
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err: unknown) {
    return {
      settings: null,
      errors: [{ layer: layerName, path, message: `Invalid JSON: ${String(err)}` }],
    }
  }

  if (schema) {
    const result = schema.safeParse(parsed)
    if (!result.success) {
      return {
        settings: null,
        errors: [
          {
            layer: layerName,
            path,
            message: `Validation failed: ${result.error.message}`,
            zodError: result.error,
          },
        ],
      }
    }
    return { settings: result.data as T, errors: [] }
  }

  return { settings: parsed as T, errors: [] }
}
