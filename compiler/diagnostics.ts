import type { Diagnostic } from '#lib/protocol'
import { NAMESPACE, SHIM_FILE } from '#compiler/shim'

// "[check] rejected type_mismatch: expected `u32`, found `u64` (play.main) at main.blood:5:18 (expr 1)"
const STAGE = /^\[[\w-]+\] rejected (?:(?<code>\w+): )?/
const WHERE = /-->\s+(?<file>[^\s:]+):(?<line>\d+):(?<column>\d+)/
const TRAILING_PLACE = / at [\w./-]+\.blood:\d+:\d+(?: \(expr \d+\))?$/
// "(play.main)", "(play:play.main)" or "(main.blood)", and positions in the compiler's own ir
const SYMBOLS_AND_IR = new RegExp(
  ` \\((?:(?:${NAMESPACE}:)?${NAMESPACE}\\.[\\w.]+|[\\w-]+\\.blood|moved at expr \\d+)\\)`,
  'g',
)

// things that only exist outside a browser show up as a link error naming a libc symbol
function explain(message: string) {
  if (message.includes('foreign symbol')) {
    return `This reaches something wasm does not have, like threads, files or sockets. blood said: ${message}`
  }

  return message
}

function parse(text: string, added: number): Diagnostic & { shim: boolean } {
  const [head = ''] = text.split('\n')
  const message = explain(head.replace(STAGE, '').replace(TRAILING_PLACE, '').replaceAll(SYMBOLS_AND_IR, ''))
  const severity = head.startsWith('warning') ? 'warning' : 'error'
  const groups = WHERE.exec(text)?.groups

  if (!groups) {
    return { severity, message, shim: false }
  }

  if (groups.file?.endsWith(SHIM_FILE)) {
    return { severity, message: `Bloodwork could not call your main: ${message}`, shim: true }
  }

  const line = Math.max(1, Number(groups.line) - added)

  return { severity, message, line, column: Number(groups.column), shim: false }
}

/** `added` is the number of lines put above the program */
export function parseDiagnostics(texts: string[], added: number): Diagnostic[] {
  const all = texts.map(text => parse(text, added))
  // when your code does not load, our call to it fails too, which only adds noise
  const yours = all.filter(diagnostic => !diagnostic.shim)

  return (yours.length > 0 ? yours : all).map(({ shim: _, ...diagnostic }) => diagnostic)
}
