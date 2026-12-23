import { ModeSwitcher } from './mode-switcher'
import { RunButton } from './run-button'

/** the build mode and the button that uses it, as one control */
export function RunControls() {
  return (
    <div className="flex">
      <ModeSwitcher className="*:last:rounded-r-none!" />
      <RunButton className="rounded-l-none" />
    </div>
  )
}
