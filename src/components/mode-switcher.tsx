import type { BuildMode } from '#lib/protocol'
import { useAtom } from 'jotai'
import { modeAtom } from '#lib/atoms/globals'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'

export function ModeSwitcher({ className }: { className?: string }) {
  const [mode, setMode] = useAtom(modeAtom)

  return (
    <ToggleGroup
      variant="outline"
      value={[mode]}
      onValueChange={([next], details) => {
        if (next !== 'dev' && next !== 'release') {
          details.cancel()
          return
        }

        setMode(next)
      }}
      className={className}
      spacing={0}
    >
      <ModeTab mode="dev" title="Names the functions in a crash" />
      <ModeTab mode="release" title="Optimised, much smaller wasm" />
    </ToggleGroup>
  )
}

function ModeTab({ mode, title }: { mode: BuildMode, title: string }) {
  return (
    <ToggleGroupItem
      value={mode}
      title={title}
      className="px-2.5 font-mono text-muted-foreground aria-pressed:text-foreground sm:w-20"
    >
      {mode}
    </ToggleGroupItem>
  )
}
