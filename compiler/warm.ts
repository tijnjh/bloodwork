// runs while the container image is built, so nobody has to wait for std to compile
import process from 'node:process'
import { Effect } from 'effect'
import { createCompiler } from '#compiler/compile'
import { EXAMPLES } from '#lib/examples'

const main = Effect.fn(function* () {
  const compiler = yield* createCompiler(process.env.COMPILER_ROOT ?? process.cwd())

  for (const { name, code, refused } of EXAMPLES) {
    for (const mode of ['dev', 'release'] as const) {
      const result = yield* compiler.compile({ code, mode })

      // failing the image build beats putting up a compiler that cannot compile
      if (!result.ok && !refused) {
        return yield* Effect.die(new Error(`${name} (${mode}): ${JSON.stringify(result.diagnostics)}`))
      }

      yield* Effect.log(`warm: ${name} (${mode}) in ${result.ms} ms`)
    }
  }
})

Effect.runPromise(main()).catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
