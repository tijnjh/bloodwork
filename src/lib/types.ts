import type { CompileResult } from './protocol'

export interface Example {
  name: string
  code: string
  /** meant to not compile, to show an error */
  refused?: true
}

/** an example or a shared link, read only until you press edit */
export interface Viewed {
  /** null for a shared link */
  name: string | null
  code: string
  /** the compiler it was shared from, releases can break old programs */
  compiler: string | null
}

export type LinkShareUnion = 'full' | 'markdown' | 'html'

export interface Frame {
  name: string
  /** frames in a row, so recursion stays one line. the engine may have cut the stack */
  times: number
}

export interface Crash {
  trap: string
  frames: Frame[]
}

export type End
  = | { kind: 'exit', code: number, failed: boolean, ms: number }
    | ({ kind: 'crash' } & Crash)
    | { kind: 'error', message: string }
    | { kind: 'timeout' }
    | { kind: 'flood' }
    | { kind: 'stopped' }

export type RunEvent
  = | { type: 'output', text: string }
    | { type: 'end', end: End }

export type Run
  = | { phase: 'idle' }
    | { phase: 'compiling' }
    | {
      phase: 'running' | 'done'
      /** what was compiled, so underlines can be dropped once you type */
      code: string
      result: CompileResult
      output: string
    }

export interface Log {
  id: number
  type: 'log' | 'ok' | 'warn' | 'error'
  text: string
  line?: number
  column?: number
}
