import type { RunEvent } from './types'
import { runProgram } from './program'

// runs one program. a worker of its own, so an endless loop can be stopped from outside

function post(event: RunEvent) {
  globalThis.postMessage(event)
}

globalThis.addEventListener('message', ({ data }: MessageEvent<Uint8Array<ArrayBuffer>>) => {
  runProgram(data, post).catch((error: unknown) => {
    post({ type: 'end', end: { kind: 'error', message: String(error) } })
  })
})
