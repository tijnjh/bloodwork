import type { RunEvent } from './types'
import { describeCrash } from './trap'

const OUTPUT_LIMIT_BYTES = 100_000
const HOST_FUNCTIONS = new Set(['bw_write', 'bw_failed'])

interface ProgramExports {
  memory: WebAssembly.Memory
  bloodwork_run: () => number
  __wasm_call_ctors?: () => void
  __blood_last_trap_ptr?: () => number
}

/** instantiates what the compiler sent back and runs its `main` */
export async function runProgram(bytes: BufferSource, post: (event: RunEvent) => void) {
  const module = await WebAssembly.compile(bytes)

  // `--allow-undefined` turns any extern symbol in your program into an import
  const unknown = WebAssembly.Module.imports(module).find(({ name }) => !HOST_FUNCTIONS.has(name))

  if (unknown) {
    post({ type: 'end', end: { kind: 'error', message: `There is no host function "${unknown.name}"` } })
    return
  }

  const decoder = new TextDecoder()
  let memory: WebAssembly.Memory | undefined
  let written = 0
  let failed = false

  const instance = await WebAssembly.instantiate(module, {
    env: {
      bw_write(pointer: number, length: number) {
        written += length

        // thrown through the wasm frames, which ends the program
        if (!memory || written > OUTPUT_LIMIT_BYTES)
          throw new Error('output limit')

        const chunk = new Uint8Array(memory.buffer, pointer >>> 0, length)
        post({ type: 'output', text: decoder.decode(chunk, { stream: true }) })
      },
      bw_failed() {
        failed = true
      },
    },
  })

  const program = instance.exports as unknown as ProgramExports
  memory = program.memory

  const started = performance.now()

  try {
    program.__wasm_call_ctors?.()

    const code = program.bloodwork_run()

    post({ type: 'end', end: { kind: 'exit', code, failed, ms: performance.now() - started } })
  }
  catch (error) {
    if (written > OUTPUT_LIMIT_BYTES) {
      post({ type: 'end', end: { kind: 'flood' } })
      return
    }

    const pointer = program.__blood_last_trap_ptr?.()
    const trap = pointer === undefined ? 0 : new DataView(program.memory.buffer).getUint32(pointer >>> 0, true)
    const cause = error instanceof Error ? error : new Error(String(error))

    post({ type: 'end', end: { kind: 'crash', ...describeCrash(trap, cause) } })
  }
}
