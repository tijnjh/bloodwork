import type { Log, Run } from '#lib/types'
import { atom } from 'jotai'

export const runAtom = atom<Run>({ phase: 'idle' })
export const logsAtom = atom<Log[]>([])
export const consoleOpenAtom = atom(false)
export const compilerAtom = atom<string | null>(null)
