import { useSetAtom } from 'jotai'
import { LoaderCircleIcon, SquareIcon, TerminalIcon } from 'lucide-react'
import { showOutputAtom } from '#lib/atoms/globals'
import { useIsMobile } from '#lib/hooks'
import { useRunner } from '#lib/runner'
import { Button } from './ui/button'

export function RunButton({ className }: { className?: string }) {
  const { phase, run, stop } = useRunner()
  const isMobile = useIsMobile()
  const setShowOutput = useSetAtom(showOutputAtom)

  if (phase === 'running') {
    return (
      <Button variant="destructive" className={className} onClick={stop}>
        <SquareIcon size={16} />
        Stop
      </Button>
    )
  }

  return (
    <Button
      className={className}
      disabled={phase === 'compiling'}
      onClick={() => {
        run()

        if (isMobile)
          setShowOutput(true)
      }}
    >
      {phase === 'compiling'
        ? <LoaderCircleIcon size={16} className="animate-spin" />
        : <TerminalIcon size={16} />}
      Run
    </Button>
  )
}
