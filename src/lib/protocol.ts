import { Schema } from 'effect'

// what the web app and the compiler say to each other

export const MAX_SOURCE_LENGTH = 64 * 1024

export const BuildModeSchema = Schema.Literals(['dev', 'release'])

export const CompileRequestSchema = Schema.Struct({
  code: Schema.String.check(Schema.isMaxLength(MAX_SOURCE_LENGTH)),
  mode: BuildModeSchema,
})

export const DiagnosticSchema = Schema.Struct({
  severity: Schema.Literals(['error', 'warning']),
  message: Schema.String,
  // missing when the problem is not at a place in your code
  line: Schema.optional(Schema.Number),
  column: Schema.optional(Schema.Number),
})

const shared = {
  diagnostics: Schema.Array(DiagnosticSchema),
  notes: Schema.Array(Schema.String),
  compiler: Schema.String,
  ms: Schema.Number,
}

export const CompileResultSchema = Schema.Union([
  Schema.Struct({ ok: Schema.Literal(true), wasm: Schema.String, ...shared }),
  Schema.Struct({ ok: Schema.Literal(false), ...shared }),
])

export type BuildMode = typeof BuildModeSchema.Type
export type CompileRequest = typeof CompileRequestSchema.Type
export type Diagnostic = typeof DiagnosticSchema.Type
export type CompileResult = typeof CompileResultSchema.Type
