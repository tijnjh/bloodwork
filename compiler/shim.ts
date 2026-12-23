// on wasm32 blood has no stdout, so writing traps. your program is left alone, and a second file
// hands `main` an output service which calls into javascript

/** the namespace and package every program is built as */
export const NAMESPACE = 'play'
export const SHIM_FILE = 'bloodwork.blood'

/** host functions the wasm imports, the manifest has to list them */
export const SYMBOLS = ['bw_write', 'bw_failed', 'bloodwork_run']

/** services `main` may ask for, and the layer that provides each */
const PROVIDED = new Map([
  ['std.sys.Stdio', 'BloodworkStdio'],
  // `std.sys.MemFs` would be next, but it reaches pthreads and does not build for wasm
  ['std.sys.Clock', 'std.sys.Clock.Fixed'],
])

export interface EntryPoint {
  /** `-> u8`, the exit status */
  returnsCode: boolean
  failures: string[]
  needs: string[]
}

const MAIN = /^[\t ]*(?:pub[\t ]+)?fn[\t ]+main[\t ]*\(\s*\)\s*(?:->\s*(?<result>\(\s*\)|[\w.]+)\s*)?(?:needs\s*\{(?<needs>[^}]*)\}\s*)?(?:fails\s*\{(?<fails>[^}]*)\}\s*)?\{/m

function parseRow(row: string | undefined) {
  return (row ?? '')
    .split(',')
    .map(item => item.trim())
    .filter(item => item !== '')
}

export function findMain(code: string): EntryPoint | undefined {
  const match = MAIN.exec(code)

  if (!match) {
    return undefined
  }

  return {
    returnsCode: match.groups?.result === 'u8',
    needs: parseRow(match.groups?.needs),
    failures: parseRow(match.groups?.fails),
  }
}

export function unprovided(entry: EntryPoint) {
  return entry.needs.filter(service => !PROVIDED.has(service))
}

/** moves the program into our namespace. `added` is how many lines that put above your code */
export function intoNamespace(code: string) {
  const declared = /^(?<indent>[\t ]*)namespace[\t ]+[\w.]+/m

  if (declared.test(code)) {
    return { code: code.replace(declared, `$<indent>namespace ${NAMESPACE}`), added: 0 }
  }

  // on a line of its own, a `///` comment at the top of yours would be refused after it
  return { code: `namespace ${NAMESPACE}\n${code}`, added: 1 }
}

// `?` is rejected on a call that cannot fail, so the call depends on the signature
function callMain({ returnsCode, failures }: EntryPoint) {
  if (failures.length === 0) {
    return returnsCode ? 'main()' : 'main()\n        0u8'
  }

  const attempt = returnsCode ? 'main()?' : 'main()?\n            0u8'

  return `try {
            ${attempt}
        } catch {
            _ => {
                BloodworkHost.failed()
                1u8
            }
        }`
}

export function renderShim(entry: EntryPoint) {
  const provided = entry.needs.flatMap(service => PROVIDED.get(service) ?? [])
  const layers = new Set(['BloodworkHost', 'BloodworkStdio', ...provided])

  return `namespace ${NAMESPACE}

shareable extern service BloodworkHost {
    fn write(bytes: [u8]) = "bw_write";
    fn failed() = "bw_failed";
}

layer BloodworkStdio: std.sys.Stdio needs { BloodworkHost } {
    fn read_in(mut into: std.bytes.Bytes) -> u64 fails { std.sys.IoError } { 0 }
    fn write_out(bytes: [u8]) fails { std.sys.IoError } { BloodworkHost.write(bytes) }
    fn write_err_bytes(bytes: [u8]) fails { std.sys.IoError } { BloodworkHost.write(bytes) }
    fn eprintln(s: str) {
        BloodworkHost.write(std.bytes.of_str(s))
        BloodworkHost.write(std.bytes.of_str("\\n"))
    }
    fn is_tty(fd: i32) -> bool { false }
    fn read_in_max(mut _into: std.bytes.Bytes, _max_bytes: u64) -> u64 fails { std.sys.IoError } { 0 }
    fn write_err_bytes_no_sigpipe(bytes: [u8]) fails { std.sys.IoError } { BloodworkHost.write(bytes) }
}

@export("bloodwork_run")
pub fn bloodwork_run() -> u8 {
    provide { ${[...layers].join(', ')} } {
        ${callMain(entry)}
    }
}
`
}
