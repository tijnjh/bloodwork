import type { Crash, Frame } from './types'

// a blood trap reaches javascript as a bare `unreachable`. the code blood leaves in memory says
// which check failed, and a dev build keeps function names in the stack

// `TRAPS` in compiler/bir/types.blood, a code is the index plus one
const TRAPS = [
  'integer_overflow',
  'division_by_zero',
  'shift_out_of_bounds',
  'bounds_check',
  'requires_violation',
  'ensures_violation',
  'arena_out_of_memory',
  'step_budget_exceeded',
  'assertion_failed',
  'utf8_boundary',
  'heap_budget_exceeded',
  'callback_off_thread',
  'host_memory_limit',
  'host_depth_limit',
  'buffer_copy_budget_exceeded',
  'host_step_limit',
  'empty_read',
  'use_after_free',
  'double_free',
  'change_under_view',
  'deadlock',
]

// "blood$play_play.pick_<hash>$<hash>", a safari or firefox stack has the same names in it
const FRAME = /blood\$\w+?_play\.(?<name>[\w.]+?)(?:_[0-9a-f]{16,})?\$[0-9a-f]+/g

export function readFrames(stack: string) {
  const frames: Frame[] = []

  for (const match of stack.matchAll(FRAME)) {
    const name = match.groups?.name ?? ''

    // our own function in the shim, not part of your program
    if (name === 'bloodwork_run')
      continue

    const last = frames.at(-1)

    if (last?.name === name)
      last.times += 1
    else
      frames.push({ name, times: 1 })
  }

  return frames
}

export function describeCrash(code: number, error: Error): Crash {
  const fallback = error instanceof RangeError ? 'stack_overflow' : error.message

  return { trap: TRAPS[code - 1] ?? fallback, frames: readFrames(error.stack ?? '') }
}
