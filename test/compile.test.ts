// compiles with the real blood and runs what comes out
import type { Compiler } from '#compiler/compile'
import type { BuildMode } from '#lib/protocol'
import type { End } from '#lib/types'
import { Buffer } from 'node:buffer'
import path from 'node:path'
import { Effect } from 'effect'
import { beforeAll, describe, expect, it } from 'vitest'
import { createCompiler } from '#compiler/compile'
import { EXAMPLES } from '#lib/examples'
import { runProgram } from '#lib/program'

// a store of its own, so tests can run next to `pnpm dev`. it is kept, so later runs start warm
const ROOT = path.resolve(import.meta.dirname, '../.work/test')

let compiler: Compiler

beforeAll(async () => {
  compiler = await Effect.runPromise(createCompiler(ROOT))
})

function compile(code: string, mode: BuildMode = 'dev') {
  return Effect.runPromise(compiler.compile({ code, mode }))
}

function example(name: string) {
  const found = EXAMPLES.find(candidate => candidate.name === name)
  if (found === undefined) {
    throw new Error(`no example called ${name}`)
  }
  return found.code
}

async function run(code: string, mode: BuildMode = 'dev') {
  const result = await compile(code, mode)
  if (!result.ok) {
    throw new Error(result.diagnostics.map(({ message }) => message).join('\n'))
  }

  let output = ''
  let end: End | undefined
  await runProgram(Buffer.from(result.wasm, 'base64'), (event) => {
    if (event.type === 'output') {
      output += event.text
    }
    else {
      ({ end } = event)
    }
  })
  return { output, end }
}

describe.each<BuildMode>(['dev', 'release'])('%s build', { timeout: 60_000 }, (mode) => {
  it('runs the blood types example', async () => {
    const { output, end } = await run(example('Blood types'), mode)
    expect(end).toMatchObject({ kind: 'exit', code: 0, failed: false })
    expect(output).toContain('O-\t gives to O- A- B- AB- O+ A+ B+ AB+\n')
    expect(output).toContain('AB+\t gives to AB+\n')
  })

  it('swaps services', async () => {
    const { output } = await run(example('Services'), mode)
    expect(output).toBe('ada: 42\nada: 21\n')
  })

  it('handles failures', async () => {
    const { output } = await run(example('Failures'), mode)
    expect(output).toBe(
      '900 ml: donated, 450 ml left\n500 ml: donated, 50 ml left\n200 ml: not enough\n',
    )
  })

  it('reports a crash', async () => {
    const { output, end } = await run(example('Crash'), mode)
    expect(output).toBe('taking sample 3 of 3\n')
    expect(end).toMatchObject({ kind: 'crash', trap: 'bounds_check' })
    if (mode === 'dev') {
      expect(end).toMatchObject({ frames: [{ name: 'pick' }, { name: 'main' }] })
    }
  })
})

describe('refusals', { timeout: 60_000 }, () => {
  it('underlines the use after move', async () => {
    const result = await compile(example('Ownership'))
    expect(result.ok).toBe(false)
    expect(result.diagnostics[0]?.line).toBeGreaterThan(1)
    expect(result.diagnostics[0]?.message).toContain('use of moved value `samples`')
    expect(result.diagnostics[0]?.message).not.toMatch(/expr \d|play/u)
  })

  it('keeps the line numbers you see', async () => {
    const result = await compile('/// doc\npub fn main() {\n    let a = nope()\n}\n')
    expect(result.diagnostics).toMatchObject([{ line: 3 }])
  })

  it('says so when main is missing or asks for too much', async () => {
    const none = await compile('fn x() {}')
    expect(none.diagnostics[0]?.message).toContain('pub fn main()')
    const fs = await compile('pub fn main() needs { std.sys.Fs } {}')
    expect(fs.diagnostics[0]?.message).toContain('std.sys.Fs')
  })

  it('handles an uncaught failure and an exit code', async () => {
    const uncaught = await run(`struct E {}
pub fn main() fails { E } {
    fail E {}
}
`)
    expect(uncaught.end).toMatchObject({ kind: 'exit', failed: true })
    const exit = await run('pub fn main() -> u8 {\n    3\n}\n')
    expect(exit.end).toMatchObject({ kind: 'exit', code: 3, failed: false })
  })

  it('stops a program that will not stop printing', async () => {
    const { output, end }
      = await run(`pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    loop {
        std.sys.Stdio.write_out("spam spam spam spam\\n")?
        if false { break }
    }
}
`)
    expect(end).toStrictEqual({ kind: 'flood' })
    expect(output.length).toBeGreaterThan(90_000)
  })

  it('reports runaway recursion', async () => {
    const { end } = await run(`fn down(n: u64) -> u64 { 1 + down(n + 1) }
pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    std.sys.Stdio.write_out("\${down(0)}")?
}
`)
    expect(end).toMatchObject({
      kind: 'crash',
      trap: 'stack_overflow',
      frames: [{ name: 'down' }],
    })
  })
})
