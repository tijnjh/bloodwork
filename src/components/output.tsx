import type { Run } from '#lib/types'
import { useAtomValue } from 'jotai'
import { runAtom } from '#lib/atoms/run'
import { cn } from '#lib/utils'

function emptyState(run: Run) {
  if (run.phase === 'compiling')
    return ['Compiling…', 'The first run after a start takes a few seconds.']

  if (run.phase === 'running')
    return ['Running…', 'Programs are stopped after 5 seconds.']

  if (run.phase === 'done') {
    return run.result.ok
      ? ['No output', 'Write to std.sys.Stdio to print something.']
      : ['Did not compile', 'The log has the details.']
  }

  return ['$ blood run', 'Press Run, or CTRL/CMD + Enter, to see what your program prints.']
}

export function Output({ className }: { className?: string }) {
  const run = useAtomValue(runAtom)

  if ((run.phase === 'running' || run.phase === 'done') && run.output !== '') {
    return (
      <section aria-label="Output" className={cn('overflow-auto bg-card p-4', className)}>
        <pre className="font-mono text-[13px]/5 wrap-break-word whitespace-pre-wrap tab-4">
          {run.output}
        </pre>
      </section>
    )
  }

  const [title, message] = emptyState(run)

  return (
    <section
      aria-label="Output"
      aria-live="polite"
      className={cn('flex cursor-default flex-col items-center justify-center overflow-auto bg-card p-6 text-center font-mono text-muted-foreground select-none', className)}
    >
      <p className="text-[28px]/[34px] font-bold text-balance">{title}</p>
      <p className="mt-3 max-w-md text-[13px]/[18px] text-balance opacity-80">{message}</p>
    </section>
  )
}
