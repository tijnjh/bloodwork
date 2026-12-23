import { ModeSwitcher } from './mode-switcher'
import { RunButton } from './run-button'

/** the build mode, next to the button that uses it */
export function RunControls() {
  return (
    <div className="flex items-center gap-2">
      <ModeSwitcher />
      <RunButton />
    </div>
  )
}
