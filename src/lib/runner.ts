import type { Fiber } from 'effect'
import type { BuildMode, CompileResult } from './protocol'
import type { End, Log } from './types'
import { Effect } from 'effect'
import { useAtomValue, useStore } from 'jotai'
import { currentAtom } from './atoms/code'
import { modeAtom } from './atoms/globals'
import { compilerAtom, consoleOpenAtom, logsAtom, runAtom } from './atoms/run'
import { compile } from './compile'
import { execute, TIME_LIMIT_MS } from './execute'

type Store = ReturnType<typeof useStore>

let fiber: Fiber.Fiber<void> | undefined
// output from a program you already stopped can still be on its way
let generation = 0
let nextId = 0

function print(store: Store, type: Log['type'], text: string, place?: Pick<Log, 'line' | 'column'>) {
  nextId += 1
  store.set(logsAtom, logs => [...logs, { id: nextId, type, text, ...place }])

  if (type === 'warn' || type === 'error')
    store.set(consoleOpenAtom, true)
}

function finish(store: Store) {
  store.set(runAtom, run => (run.phase === 'running' ? { ...run, phase: 'done' } : run))
}

function describeEnd(store: Store, end: End) {
  switch (end.kind) {
    case 'exit':
      if (end.failed)
        print(store, 'error', 'main returned an uncaught failure')
      else
        print(store, end.code === 0 ? 'ok' : 'error', `exit ${end.code} after ${Math.max(1, Math.round(end.ms))} ms`)
      break
    case 'crash':
      print(store, 'error', [
        `Trapped: ${end.trap}`,
        ...end.frames.map(({ name, times }, index) =>
          // engines cut stacks short, so a count would be wrong
          `  ${index === 0 ? 'in' : 'called from'} ${name}${times > 1 ? ', repeatedly' : ''}`),
      ].join('\n'))
      break
    case 'error':
      print(store, 'error', end.message)
      break
    case 'timeout':
      print(store, 'error', `Stopped after ${TIME_LIMIT_MS / 1000} seconds`)
      break
    case 'flood':
      print(store, 'error', 'Stopped, it printed more than 100 kB')
      break
    case 'stopped':
      print(store, 'warn', 'Stopped')
  }
}

function describeResult(store: Store, result: CompileResult) {
  for (const { severity, message, line, column } of result.diagnostics)
    print(store, severity === 'error' ? 'error' : 'warn', message, { line, column })

  for (const note of result.notes)
    print(store, 'warn', note)
}

const pipeline = Effect.fn(function* (store: Store, code: string, mode: BuildMode, sharedFrom: string | null) {
  const mine = generation

  store.set(runAtom, { phase: 'compiling' })
  store.set(logsAtom, [])

  const result = yield* compile({ code, mode }).pipe(
    Effect.catchTag('CompileError', error => Effect.sync(() => {
      print(store, 'error', error.message)
      store.set(runAtom, { phase: 'idle' })
      return null
    })),
  )

  if (!result)
    return

  store.set(compilerAtom, result.compiler)

  if (sharedFrom && sharedFrom !== result.compiler)
    print(store, 'warn', `Shared from blood ${sharedFrom}, compiled with ${result.compiler}`)

  describeResult(store, result)

  if (!result.ok) {
    store.set(runAtom, { phase: 'done', code, result, output: '' })
    return
  }

  const wasm = Uint8Array.from(atob(result.wasm), char => char.charCodeAt(0))

  print(store, 'log', `Compiled ${(wasm.length / 1000).toFixed(1)} kB in ${result.ms} ms with blood ${result.compiler}`)
  store.set(runAtom, { phase: 'running', code, result, output: '' })

  const end = yield* execute(wasm, (text) => {
    if (mine !== generation)
      return

    store.set(runAtom, run => (run.phase === 'running' ? { ...run, output: run.output + text } : run))
  })

  finish(store)
  describeEnd(store, end)
})

export function useRunner() {
  const store = useStore()
  const { phase } = useAtomValue(runAtom)

  function run() {
    if (store.get(runAtom).phase === 'compiling')
      return

    fiber?.interruptUnsafe()
    generation += 1

    const { code, sharedFrom } = store.get(currentAtom)

    fiber = Effect.runFork(
      pipeline(store, code, store.get(modeAtom), sharedFrom).pipe(
        Effect.catchDefect(defect => Effect.sync(() => {
          print(store, 'error', String(defect))
          store.set(runAtom, { phase: 'idle' })
        })),
      ),
    )
  }

  function stop() {
    fiber?.interruptUnsafe()
    generation += 1
    finish(store)
    describeEnd(store, { kind: 'stopped' })
  }

  return { phase, run, stop }
}
