import type { CompileRequest } from './protocol'
import { Data, Effect, Schema } from 'effect'
import { CompileResultSchema } from './protocol'

export class CompileError extends Data.TaggedError('CompileError')<{ message: string }> {}

function unreachable() {
  const hint = import.meta.env.DEV ? 'is `pnpm dev` running?' : 'try again in a moment'

  return new CompileError({ message: `Could not reach the compiler, ${hint}` })
}

export const compile = Effect.fn(function* (request: CompileRequest) {
  const response = yield* Effect.tryPromise({
    try: () => fetch('/api/compile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    }),
    catch: unreachable,
  })

  const body = yield* Effect.tryPromise({
    try: () => response.json() as Promise<unknown>,
    catch: unreachable,
  })

  if (!response.ok) {
    const { error } = body as { error?: string }
    return yield* Effect.fail(new CompileError({ message: error ?? 'The compiler failed' }))
  }

  return yield* Schema.decodeUnknownEffect(CompileResultSchema)(body).pipe(
    Effect.mapError(() => new CompileError({ message: 'The compiler answered with something else' })),
  )
})
