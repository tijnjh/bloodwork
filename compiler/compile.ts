import type { Buffer } from 'node:buffer'
import type { EntryPoint } from '#compiler/shim'
import type { CompileRequest, CompileResult, Diagnostic } from '#lib/protocol'
import { spawn } from 'node:child_process'
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { Data, Effect, Option, Schema, Semaphore } from 'effect'
import { parseDiagnostics } from '#compiler/diagnostics'
import { findMain, intoNamespace, NAMESPACE, renderShim, SHIM_FILE, SYMBOLS, unprovided } from '#compiler/shim'
import { bloodVersion, findBlood, sandboxProfile, wasmLdScript } from '#compiler/toolchain'

const TIMEOUT_MS = 20_000
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024

const MANIFEST = `Package {
    name: "${NAMESPACE}"
    version: "0.1.0"
    entry: "${NAMESPACE}.main"
    ffi: Ffi {
        symbols: [${SYMBOLS.map(symbol => JSON.stringify(symbol)).join(', ')}],
        common: Link { ld_flags: ["--allow-undefined"] },
    }
}
`

export class CompilerError extends Data.TaggedError('CompilerError')<{ message: string }> {}

// the parts used of what `blood --json build` prints
const BloodReport = Schema.Struct({
  ok: Schema.Boolean,
  diagnostics: Schema.optional(Schema.Array(Schema.Unknown)),
  warnings: Schema.optional(Schema.Array(Schema.Unknown)),
  message: Schema.optional(Schema.String),
})

function readReport(stdout: string) {
  try {
    return Option.getOrUndefined(Schema.decodeUnknownOption(BloodReport)(JSON.parse(stdout)))
  }
  catch {
    return undefined
  }
}

// blood starts clang and wasm-ld, so interrupting has to take down the whole process group
function runProcess(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return Effect.callback<{ stdout: string, stderr: string }, CompilerError>((resume) => {
    const child = spawn(command, args, { cwd, env, detached: true })
    let stdout = ''
    let stderr = ''

    function kill() {
      if (child.pid === undefined)
        return

      try {
        process.kill(-child.pid, 'SIGKILL')
      }
      catch {
        // it already exited
      }
    }

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()

      if (stdout.length > MAX_OUTPUT_BYTES)
        kill()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-8000)
    })
    child.on('error', error => resume(Effect.fail(new CompilerError({ message: error.message }))))
    child.on('close', () => resume(Effect.succeed({ stdout, stderr })))

    return Effect.sync(kill)
  })
}

function notesFor(code: string, { needs }: EntryPoint) {
  const notes: string[] = []

  if (/\bdbg\s*\(/.test(code)) {
    notes.push('`dbg()` is discarded on wasm, write to std.sys.Stdio to see a value')
  }

  if (code.includes('std.sys.Host')) {
    notes.push('std.sys.Host brings its own stdout, which wasm does not have. Ask for `needs { std.sys.Stdio }` to see output')
  }

  if (needs.includes('std.sys.Clock')) {
    notes.push('The clock is frozen at 0 in here')
  }

  return notes
}

export type Compiler = Effect.Success<ReturnType<typeof createCompiler>>

/** one warm blood package that every program is built in, one at a time */
export const createCompiler = Effect.fn(function* (root: string) {
  const blood = findBlood()
  const version = bloodVersion(blood)

  // a new compiler gets a new store
  const work = path.join(root, '.work', version)
  const pack = path.join(work, 'package')
  const temporary = path.join(work, 'tmp')
  const linker = path.join(work, 'wasm-ld')
  const profile = path.join(work, 'sandbox.sb')
  const output = path.join(work, 'out.wasm')

  yield* Effect.tryPromise({
    try: async () => {
      await mkdir(pack, { recursive: true })
      await mkdir(temporary, { recursive: true })
      await writeFile(path.join(pack, 'package.blood'), MANIFEST)
      await writeFile(linker, wasmLdScript())
      await chmod(linker, 0o755)
      await writeFile(profile, sandboxProfile(work))
    },
    catch: error => new CompilerError({ message: `failed to set up ${work}: ${error}` }),
  })

  // nothing from your environment reaches blood, and its caches stay in `work`
  const env = {
    PATH: '/usr/bin:/bin',
    HOME: work,
    TMPDIR: temporary,
    XDG_CACHE_HOME: path.join(work, 'cache'),
    BLOOD_WASM_LD: linker,
  }

  const build = Effect.fn(function* ({ code, mode }: CompileRequest) {
    const started = performance.now()
    const elapsed = () => Math.round(performance.now() - started)

    function failure(diagnostics: Diagnostic[], notes: string[] = []): CompileResult {
      return { ok: false, diagnostics, notes, compiler: version, ms: elapsed() }
    }

    function refuse(message: string, notes?: string[]) {
      return failure([{ severity: 'error', message }], notes)
    }

    const entry = findMain(code)

    if (!entry) {
      return refuse('Add a `pub fn main()` to run')
    }

    const notes = notesFor(code, entry)
    const missing = unprovided(entry)

    if (missing.length > 0) {
      return refuse(`main needs ${missing.join(', ')}, which Bloodwork cannot provide in a browser`, notes)
    }

    const program = intoNamespace(code)

    yield* Effect.tryPromise({
      try: async () => {
        await writeFile(path.join(pack, 'main.blood'), program.code)
        await writeFile(path.join(pack, SHIM_FILE), renderShim(entry))
        await rm(output, { force: true })
      },
      catch: error => new CompilerError({ message: `failed to write the package: ${error}` }),
    })

    const args = [
      '--json',
      '--no-color',
      'build',
      '--all-errors',
      `--${mode}`,
      '--target',
      'wasm32-unknown-unknown',
      '--emit',
      'cdylib',
      '-o',
      output,
    ]

    const sandboxed = process.platform === 'darwin'
      ? runProcess('/usr/bin/sandbox-exec', ['-f', profile, blood, ...args], pack, env)
      : runProcess(blood, args, pack, env)

    const finished = yield* sandboxed.pipe(
      Effect.timeoutOrElse({ duration: TIMEOUT_MS, orElse: () => Effect.succeed(null) }),
    )

    if (!finished) {
      return refuse(`Compiling took longer than ${TIMEOUT_MS / 1000} seconds`, notes)
    }

    const report = readReport(finished.stdout)
    const texts = [...(report?.diagnostics ?? []), ...(report?.warnings ?? [])].filter(text => typeof text === 'string')
    const diagnostics = parseDiagnostics(texts, program.added)

    if (!report?.ok) {
      if (diagnostics.length === 0) {
        const message = report?.message ?? (finished.stderr.trim() || 'blood failed without output')
        diagnostics.push(...parseDiagnostics([message], program.added))
      }

      return failure(diagnostics, notes)
    }

    const wasm = yield* Effect.tryPromise({
      try: () => readFile(output),
      catch: error => new CompilerError({ message: `failed to read the wasm: ${error}` }),
    })

    return {
      ok: true,
      wasm: wasm.toString('base64'),
      diagnostics,
      notes,
      compiler: version,
      ms: elapsed(),
    } satisfies CompileResult
  })

  // every build shares the package, so they take turns
  const lock = yield* Semaphore.make(1)

  return {
    version,
    compile: (request: CompileRequest) => lock.withPermit(build(request)),
  }
})
