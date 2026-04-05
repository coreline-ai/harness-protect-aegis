import type { ZodSchema } from 'zod'

export interface SettingsLayer {
  name: string
  path: string
  priority: number
  readonly?: boolean
  schema?: ZodSchema
}

export interface ValidationError {
  layer: string
  path: string
  message: string
  zodError?: unknown
}

export interface SettingsResult<T = Record<string, unknown>> {
  merged: T
  perSource: Map<string, T | null>
  errors: ValidationError[]
}
