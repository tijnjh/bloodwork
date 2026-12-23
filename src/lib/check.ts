// compiles what you typed once you stop, only for what is wrong with it
import type { Fiber } from 'effect'
import type { Diagnostic } from './protocol'
import { Effect } from 'effect'
import { atom, useStore } from 'jotai'
import { viewedAtom } from './atoms/code'
import { runAtom } from './atoms/run'
import { compile } from './compile'

const PAUSE_MS = 1200
// the site allows 30 compiles a minute, and Run needs its share of those
const APART_MS = 4000

export const checkAtom = atom<{ code: string, diagnostics: readonly Diagnostic[] } | null>(null)

let fiber: Fiber.Fiber<void> | undefined
let last = 0

export function useCheck() {
  const store = useStore()

  return (code: string) => {
    fiber?.interruptUnsafe()

    fiber = Effect.runFork(Effect.gen(function* () {
      yield* Effect.sleep(Math.max(PAUSE_MS, last + APART_MS - Date.now()))

      const run = store.get(runAtom)

      // examples and shared links wait for Run, so only looking never wakes the compiler. and if you
      // pressed Run in the meantime, that answers the same
      if (store.get(viewedAtom) || run.phase === 'compiling' || (run.phase !== 'idle' && run.code === code))
        return

      last = Date.now()
      const { diagnostics } = yield* compile({ code, mode: 'dev' })
      store.set(checkAtom, { code, diagnostics })
    // nobody asked for this compile, so it fails quietly
    }).pipe(Effect.ignore))
  }
}
