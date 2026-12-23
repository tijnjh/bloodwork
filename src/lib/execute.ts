import type { End, RunEvent } from './types'
import { Effect } from 'effect'

export const TIME_LIMIT_MS = 5000

/** interrupting it stops the program */
export function execute(wasm: Uint8Array<ArrayBuffer>, onOutput: (text: string) => void) {
  return Effect.acquireUseRelease(
    Effect.sync(() => new Worker(new URL('./runner.worker.ts', import.meta.url), { type: 'module' })),
    worker => Effect.callback<End>((resume) => {
      worker.addEventListener('message', ({ data }: MessageEvent<RunEvent>) => {
        if (data.type === 'output')
          onOutput(data.text)
        else
          resume(Effect.succeed(data.end))
      })
      worker.addEventListener('error', (event) => {
        resume(Effect.succeed({ kind: 'error', message: event.message }))
      })
      worker.postMessage(wasm)
    }),
    worker => Effect.sync(() => worker.terminate()),
  ).pipe(
    Effect.timeoutOrElse({
      duration: TIME_LIMIT_MS,
      orElse: () => Effect.succeed<End>({ kind: 'timeout' }),
    }),
  )
}
