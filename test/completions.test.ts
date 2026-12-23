import type { Compiler } from '#compiler/compile'
import type { Module } from '#lib/std'
import path from 'node:path'
import { Effect } from 'effect'
import { beforeAll, describe, expect, it } from 'vitest'
import { createCompiler } from '#compiler/compile'
import { complete, explain } from '#lib/completions'
import { EXAMPLES } from '#lib/examples'
import { CONSTRUCTORS, METHODS, STD } from '#lib/std'

/** suggestions at the `|` */
function at(source: string) {
  const offset = source.indexOf('|')

  return complete(source.slice(0, offset) + source.slice(offset + 1), offset).map(({ label }) => label)
}

const PROGRAM = `
struct Sample { name: str, cells: Vec<u64> }
enum Verdict { Clean, Sick { why: str }, Unknown(u8) }
service Lab { fn count(patient: str) -> u64 }
layer Steady: Lab { fn count(patient: str) -> u64 { 1 } }
fn Sample.total(s: Sample) -> u64 { s.cells.len() }
fn label(sample: Sample) -> str { sample.name.clone() }
`

describe('complete', () => {
  it('offers your names, keywords and snippets', () => {
    const found = at(`${PROGRAM}fn f() { let amount = 1\n  am| }`)
    expect(found).toEqual(expect.arrayContaining(['amount', 'label', 'Sample', 'Verdict', 'Lab', 'Steady', 'match', 'main', 'std']))
    expect(found).not.toContain('am')
  })

  it('knows fields and methods of a struct', () => {
    expect(at(`${PROGRAM}fn f(s: Sample) { s.| }`)).toStrictEqual(['name', 'cells', 'total'])
    expect(at(`${PROGRAM}fn f(s: Sample) { s.cells.pu| }`)).toContain('push')
    expect(at(`${PROGRAM}fn f() { let s = Sample { name: "a", cells: [] }\n s.| }`)).toContain('cells')
  })

  it('sees obvious types', () => {
    expect(at('fn f() { let a = "x"\n a.| }')).toContain('starts_with')
    expect(at('fn f() { let a: Map<str, u64> = Map.new()\n a.| }')).toContain('lookup')
    expect(at('fn f() { let a = std.bytes.Bytes.new()\n a.| }')).toContain('to_str')
    expect(at(`${PROGRAM}fn f(s: Sample) { let a = label(s)\n a.| }`)).toContain('trim')
  })

  it('walks std and your types', () => {
    expect(at('fn f() { std.| }')).toStrictEqual(['bytes', 'num', 'sys', 'text'])
    expect(at('fn f() { std.sys.Stdio.wr| }')).toContain('write_out')
    expect(at(`${PROGRAM}fn f() { Lab.| }`)).toStrictEqual(['count'])
    expect(at(`${PROGRAM}fn f() { Verdict.| }`)).toStrictEqual(['Clean', 'Sick', 'Unknown'])
    expect(at('fn f() { Vec.| }')).toStrictEqual(['new', 'with_capacity'])
  })

  it('fills rows with what belongs there', () => {
    expect(at(`${PROGRAM}fn f() needs { | }`)).toStrictEqual(['std.sys.Stdio', 'std.sys.Clock', 'Lab'])
    expect(at(`${PROGRAM}fn f() { provide { | } }`)).toStrictEqual(['Steady'])
  })

  it('keeps quiet in comments, strings, ranges and new names', () => {
    for (const source of ['// a|', 'let x = "a|', 'let x = "// a|', 'for i in 0..| ', 'let na|', 'fn na|', 'let x = 1|']) {
      expect(at(source), source).toStrictEqual([])
    }

    // eslint-disable-next-line no-template-curly-in-string -- blood's interpolation
    expect(at('fn f() { let name = "x"\n let y = "${na|" }')).toContain('name')
  })

  it('stays quick on brackets that never close', () => {
    for (const code of ['struct A {'.repeat(6500), 'enum A {'.repeat(8000), 'fn f('.repeat(13000)]) {
      const started = performance.now()
      complete(`${code}\n`, code.length + 1)
      expect(performance.now() - started).toBeLessThan(500)
    }
  })

  it('reads parameters with parentheses in their type', () => {
    expect(at('fn f(pair: (u64, u64), name: str) { nam| }')).toContain('name')
  })

  it('explains the name under the cursor', () => {
    function hover(marked: string) {
      const offset = marked.indexOf('|')

      return explain(marked.slice(0, offset) + marked.slice(offset + 1), offset)?.code
    }

    expect(hover(`${PROGRAM}fn f(s: Sample) { s.na|me }`)).toBe('name: str')
    expect(hover(`${PROGRAM}fn f(s: Sam|ple) {}`)).toBe('struct Sample {\n    name: str,\n    cells: Vec<u64>,\n}')
    expect(hover('fn f() { let a = "x"\n a.star|ts_with("y") }')).toBe('fn starts_with(str) -> bool')
    expect(hover('fn f() { std.sys.Stdio.write_|out("") }')).toBe('fn write_out([u8]) fails { std.sys.IoError }')
    expect(hover('fn f(a: u64) {}\nfn g() { let a = "x"\n |a }')).toBe('a: str')
    expect(hover('fn f() { unknown.le|n() }')).toBeUndefined()
    expect(hover('// std.sys.Stdio.write_|out')).toBeUndefined()
    expect(hover('fn f() { let a = 1\n "a|" }')).toBeUndefined()
  })

  it('survives every example at every position', () => {
    for (const { code } of EXAMPLES) {
      for (let offset = 0; offset <= code.length; offset++) {
        complete(code, offset)
      }
    }
  })
})

// calls everything in std.ts once, so nothing can be suggested that does not exist
const EVERYTHING = `
pub fn main() needs { std.sys.Stdio, std.sys.Clock } fails { std.sys.IoError, std.Malformed, std.Overflow, std.NotFound } {
    let text: str = "a b"
    let n = text.len() + text.byte(0).to_u64()
    let flags = text.is_empty() || text.starts_with("a") || text.ends_with("b") || text.contains(" ")
    let found = text.find("b")?
    let copy = text.clone()
    copy.push("c")
    let trimmed = copy.trim()
    let words = text.split(" ")
    let lines = text.lines()
    let swapped = text.replace("a", "b")
    let chars = text.chars()

    let list: Vec<u64> = Vec.new()
    let other: Vec<u64> = Vec.with_capacity(4)
    list.push(1)
    other.push(list.get(0)?)
    let has = list.contains(1) || list.is_empty()
    list.sort()
    let first = list.get_cloned(0)
    let part = list.slice(0, 1)
    let again = list.clone()
    let last = list.pop()?
    list.clear()

    let map: Map<str, u64> = Map.new()
    map.insert("a", 1)
    let size = map.len() + map.get("a")?
    let looked = map.lookup("a")
    let inside = map.contains("a")
    let gone = map.remove("a")

    let set: Set<u64> = Set.new()
    let added = set.insert(1)
    let held = set.contains(1)
    let count = set.len()
    let removed = set.remove(1)

    let maybe: Option<u64> = .Some(1)
    let nothing: Option<u64> = .None
    let either = maybe.is_some() || nothing.is_none()
    let mapped = maybe.map { move x => x + 1 }
    let value = mapped.unwrap_or(0)
    let good: Result<u64, str> = .Ok(1)
    let bad: Result<u64, str> = .Err("no")
    let which = good.is_ok() || bad.is_err()
    let kept = good.ok()
    let why = bad.err()

    let bytes = std.bytes.Bytes.new()
    let roomy = std.bytes.Bytes.with_capacity(8)
    bytes.push_byte(1)
    bytes.push_str("a")
    bytes.push_bytes(std.bytes.of_str("b"))
    bytes.push_u64(1)
    bytes.push_i64(1)
    let filled = bytes.len() > 0 || bytes.is_empty()
    bytes.clear()
    let back = bytes.to_str()?

    let number = 1u64
    let casts = number.to_u8().to_u64() + number.to_i64().to_u64() + number.to_f64().to_u64()
    let parsed = std.num.parse_u64("1")? + std.num.min(1u64, 2) + std.num.max(1u64, 2) + std.num.clamp(5u64, 1, 2)
    let signed = std.num.parse_i64("-1")?
    let real = std.num.parse_f64("1.5")?

    let joined = std.text.join(["a", "b"], ",")
    let shown = std.text.show(number)
    std.text.push_u64(mut joined, 1)
    std.text.push_i64(mut joined, -1)

    std.sys.Stdio.eprintln(shown)
    std.sys.Stdio.write_out(joined)?
}
`

describe('std.ts', () => {
  let compiler: Compiler

  beforeAll(async () => {
    compiler = await Effect.runPromise(createCompiler(path.resolve(import.meta.dirname, '../.work/test-std')))
  })

  it('only lists what blood has', { timeout: 60_000 }, async () => {
    const result = await Effect.runPromise(compiler.compile({ code: EVERYTHING, mode: 'dev' }))
    expect(result.ok ? [] : result.diagnostics).toStrictEqual([])
  })

  it('has all of it called above', () => {
    function names(module: Module): string[] {
      return Object.entries(module).flatMap(([name, value]) => (typeof value === 'object' ? [name, ...names(value)] : [name]))
    }

    const listed = [...names(STD), ...[...Object.values(METHODS), ...Object.values(CONSTRUCTORS)].flatMap(Object.keys)]

    for (const name of new Set(listed)) {
      expect(EVERYTHING, name).toMatch(new RegExp(`\\b${name}\\b`))
    }
  })
})
