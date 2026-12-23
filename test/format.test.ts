import type { Compiler } from '#compiler/compile'
import path from 'node:path'
import { Effect } from 'effect'
import { beforeAll, describe, expect, it } from 'vitest'
import { createCompiler } from '#compiler/compile'
import { EXAMPLES } from '#lib/examples'
import { format } from '#lib/format'

// breaks at everything it can: nested calls, generics, rows, chains and strings with brackets in them
const CRAMPED = `struct Pair { left: u64, right: u64 }
fn count(names: Map<str, u64>, extra: Vec<u64>, limit: u64) -> u64 { names.len() + extra.len() + limit }
pub fn main() needs { std.sys.Stdio, std.sys.Clock } fails { std.sys.IoError } {
let pair = Pair { left: 1, right: 2 }
  let names: Map<str, u64> = Map.new()
      let total = count(names, [pair.left, pair.right], pair.left +
pair.right)
let words = "a b"
  let size = words
.trim()
.len()
    std.sys.Stdio.write_out("{ not a bracket ) \${count(names, [1, 2], size)} \${"}"} \${total}\\n")?; let brace: u8 = '{'
}
`

/** all the formatter may change */
function squashed(code: string) {
  return code.replace(/\s/g, '')
}

describe('format', () => {
  it('indents by the brackets', () => {
    expect(format('fn f() {\nif a {\n      g(move x => {\nx\n})\n  } else {\n}\n\n\n\n}')).toBe(
      'fn f() {\n    if a {\n        g(move x => {\n            x\n        })\n    } else {\n    }\n\n}\n',
    )
  })

  it('indents lines that carry on', () => {
    expect(format('fn f()\nneeds { A }\n{\nlet a = x\n.trim()\nlet b =\n1\nmatch b {\n.Some(v) => v,\n}\n}')).toBe(
      'fn f()\n    needs { A }\n{\n    let a = x\n        .trim()\n    let b =\n        1\n    match b {\n        .Some(v) => v,\n    }\n}\n',
    )
  })

  it('wraps long lines at brackets', () => {
    expect(format('fn add(first: u64, second: Map<str, u64>) -> u64 { first }', 30)).toBe(
      'fn add(\n    first: u64,\n    second: Map<str, u64>\n) -> u64 { first }\n',
    )
  })

  it('does not break parentheses that only group', () => {
    const code = 'fn f(a: bool) -> bool {\n    (a || !a) && (a || !a) && (a || !a)\n}\n'

    expect(format(code, 20)).toBe(code.replace('f(a: bool)', 'f(\n    a: bool\n)'))
  })

  it('leaves strings and comments as they are', () => {
    const code = 'fn f() {\n    let a = "one {\n  two   "\n    // ( [ { a very long comment that goes on and on and on and on and on, and on\n}\n'

    expect(format(code, 40)).toBe(code)
  })

  it('only changes whitespace, and settles at once', () => {
    for (const code of [CRAMPED, ...EXAMPLES.map(example => example.code)]) {
      for (const width of [20, 80]) {
        const formatted = format(code, width)

        expect(squashed(formatted)).toBe(squashed(code))
        expect(format(formatted, width)).toBe(formatted)
      }
    }
  })

  it('keeps the examples as they were written', () => {
    for (const { code } of EXAMPLES)
      expect(format(code)).toBe(code)
  })

  it('stays quick on brackets that never close or never stop', () => {
    for (const code of ['(a, '.repeat(16_000), `${'f(aaaaaaaa, '.repeat(2500)}${')'.repeat(2500)}`, '"${'.repeat(20_000)]) {
      const started = performance.now()
      format(code)
      expect(performance.now() - started).toBeLessThan(2000)
    }
  })

  describe('compiled', () => {
    let compiler: Compiler

    beforeAll(async () => {
      compiler = await Effect.runPromise(createCompiler(path.resolve(import.meta.dirname, '../.work/test-format')))
    })

    async function outcome(code: string) {
      const result = await Effect.runPromise(compiler.compile({ code, mode: 'dev' }))

      return { ok: result.ok, messages: result.diagnostics.map(diagnostic => diagnostic.message) }
    }

    it('means the same after wrapping as much as it can', { timeout: 120_000 }, async () => {
      // or comparing what comes out would not say much
      expect(await outcome(CRAMPED)).toStrictEqual({ ok: true, messages: [] })

      for (const code of [CRAMPED, ...EXAMPLES.map(example => example.code)])
        expect(await outcome(format(code, 20))).toStrictEqual(await outcome(code))
    })
  })
})
