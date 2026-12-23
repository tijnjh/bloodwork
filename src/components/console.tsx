import type { Log } from '#lib/types'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { CheckIcon, ChevronUpIcon, CircleXIcon, Trash2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEventListener } from 'usehooks-ts'
import { editorAtom, showOutputAtom } from '#lib/atoms/globals'
import { consoleOpenAtom, logsAtom } from '#lib/atoms/run'
import { cn } from '#lib/utils'
import { Button } from './ui/button'

export function Console() {
  const [logs, setLogs] = useAtom(logsAtom)
  const [isOpen, setIsOpen] = useAtom(consoleOpenAtom)
  const [cleared, setCleared] = useState(false)
  const clearedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const logCounts = {
    log: logs.filter(l => l.type === 'log' || l.type === 'ok').length,
    warn: logs.filter(l => l.type === 'warn').length,
    error: logs.filter(l => l.type === 'error').length,
  }

  function toggle() {
    setIsOpen(prev => !prev)
  }

  function markCleared() {
    setCleared(true)
    clearTimeout(clearedTimerRef.current)
    clearedTimerRef.current = setTimeout(setCleared, 2000, false)
  }

  useEffect(() => {
    return () => clearTimeout(clearedTimerRef.current)
  }, [])

  useEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
      event.preventDefault()
      toggle()
    }
  })

  return (
    <section aria-label="Log" className="border-t bg-card">
      <div className="flex items-center justify-between gap-4 px-4 py-2">
        <div className="flex items-center gap-2">
          <h3 className="font-medium">Log</h3>

          <div className="flex items-center gap-2 text-xs">

            {logCounts.log > 0 && (
              <span className="rounded-full border bg-muted px-2 py-0.5">
                {logCounts.log}
              </span>
            )}

            {logCounts.warn > 0 && (
              <span className="rounded-full border bg-warning/10 px-2 py-0.5 text-warning">
                {logCounts.warn}
              </span>
            )}

            {logCounts.error > 0 && (
              <span className="rounded-full border bg-destructive/10 px-2 py-0.5 text-destructive">
                {logCounts.error}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => {
              setLogs([])
              markCleared()
            }}
            size="icon"
            className="relative"
            variant="destructive"
          >

            <CheckIcon size={16} className={cn('absolute scale-0 transition-all', cleared && 'scale-100')} />
            <Trash2Icon size={16} className={cn('transition-all', cleared && 'scale-0')} />
            <span className="sr-only">Clear log</span>
          </Button>

          <Button size="icon" variant="outline" onClick={toggle}>
            <ChevronUpIcon size={14} className={cn('transition-transform', isOpen && '-rotate-180')} />
            <span className="sr-only">{isOpen ? 'Hide log' : 'Show log'}</span>
          </Button>
        </div>
      </div>

      <div
        inert={!isOpen}
        className={cn(
          'flex flex-col overflow-y-auto border-t px-4 transition-[height]',
          isOpen ? 'h-72' : 'h-0',
        )}
      >
        {logs.map(log => (
          <ConsoleMessage key={log.id} log={log} />
        ))}
        <div className="mt-2" />
      </div>
    </section>
  )
}

function ConsoleMessage({ log: { type, text, line, column } }: { log: Log }) {
  const editor = useAtomValue(editorAtom)?.editor
  const setShowOutput = useSetAtom(showOutputAtom)

  const className = cn(
    'mt-2 flex shrink-0 items-center gap-3 overflow-clip rounded-md border px-3 py-2 text-left text-xs',
    type === 'ok' && 'text-success',
    type === 'error' && 'bg-destructive/10 text-destructive',
    type === 'warn' && 'bg-warning/10 text-warning',
  )

  const content = (
    <>
      {type === 'error' && <CircleXIcon size={14} className="shrink-0" />}
      {type === 'warn' && <TriangleAlertIcon size={14} className="shrink-0" />}

      <span className="min-w-0 font-mono wrap-break-word whitespace-pre-wrap">
        {line !== undefined && <span className="font-bold">{`${line}:${column} `}</span>}
        {text}
      </span>
    </>
  )

  if (line === undefined)
    return <div className={className}>{content}</div>

  return (
    <button
      type="button"
      className={cn(className, 'cursor-pointer')}
      onClick={() => {
        setShowOutput(false)
        editor?.revealLineInCenterIfOutsideViewport(line)
        editor?.setPosition({ lineNumber: line, column: column ?? 1 })
        editor?.focus()
      }}
    >
      {content}
    </button>
  )
}
