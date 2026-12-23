import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { parseDiagnostics } from '#compiler/diagnostics'
import { findMain, intoNamespace, renderShim, unprovided } from '#compiler/shim'
import { decode, encode } from '#lib/codec'
import { MAX_SOURCE_LENGTH } from '#lib/protocol'
import { describeCrash, readFrames } from '#lib/trap'

describe('findMain', () => {
  it('reads the signature', () => {
    expect(
      findMain('pub fn main() -> u8 needs { std.sys.Stdio, a.B } fails { E } {\n}'),
    ).toStrictEqual({ returnsCode: true, needs: ['std.sys.Stdio', 'a.B'], failures: ['E'] })
    expect(findMain('fn main() {}')).toStrictEqual({
      returnsCode: false,
      needs: [],
      failures: [],
    })
  })

  it('ignores a commented out main', () => {
    expect(findMain('// pub fn main() {}\nfn mainly() {}')).toBeUndefined()
  })

  it('lists what it cannot provide', () => {
    const entry = findMain('fn main() needs { std.sys.Fs, std.sys.Stdio } {}')
    expect(entry && unprovided(entry)).toStrictEqual(['std.sys.Fs'])
  })

  it('only uses `?` on a main that can fail', () => {
    const infallible = renderShim({ returnsCode: false, needs: [], failures: [] })
    expect(infallible).not.toContain('main()?')
  })
})

describe('intoNamespace', () => {
  it('renames a declared namespace in place', () => {
    expect(intoNamespace('// hi\nnamespace a.b\nfn x() {}')).toStrictEqual({
      code: '// hi\nnamespace play\nfn x() {}',
      added: 0,
    })
  })

  it('adds one as a line of its own', () => {
    expect(intoNamespace('/// doc')).toStrictEqual({ code: 'namespace play\n/// doc', added: 1 })
  })
})

describe('parseDiagnostics', () => {
  const yours
    = '[check] rejected type_mismatch: expected `u32`, found `u64` (play.main) at main.blood:3:18 (expr 1)\n  --> main.blood:3:18\n'
  const ours = '[load] rejected unbound_name: main is not bound\n  --> bloodwork.blood:20:15\n'

  it('points at the line you typed', () => {
    expect(parseDiagnostics([yours], 1)).toStrictEqual([
      { severity: 'error', message: 'expected `u32`, found `u64`', line: 2, column: 18 },
    ])
  })

  it('leaves out compiler internals', () => {
    const moved
      = '[own] rejected use_after_move: use of moved value `a` (moved at expr 6) — `.clone()` it (play:play.main)\n  --> main.blood:2:1\n'
    expect(parseDiagnostics([moved], 0)[0]?.message).toBe('use of moved value `a` — `.clone()` it')
  })

  it('drops the noise from our own file when yours has errors', () => {
    expect(parseDiagnostics([yours, ours], 0)).toHaveLength(1)
    expect(parseDiagnostics([ours], 0)[0]?.message).toContain('could not call your main')
  })
})

describe('share links', () => {
  it('round trips', () => {
    // eslint-disable-next-line no-template-curly-in-string
    const code = 'fn main() { "🩸 ${x}" }\n'
    expect(Effect.runSync(decode(Effect.runSync(encode(code))))).toBe(code)
  })

  it('refuses garbage and anything too large', () => {
    const fails = (str: string) => Effect.runSyncExit(decode(str))._tag === 'Failure'

    expect(fails('not*base64')).toBe(true)
    expect(fails(Effect.runSync(encode('a'.repeat(MAX_SOURCE_LENGTH + 1))))).toBe(true)
    expect(fails(Effect.runSync(encode('a'.repeat(MAX_SOURCE_LENGTH * 8))))).toBe(true)
  })
})

describe('crashes', () => {
  const hash = '580f5aa404a2b795ee9c33e224032faf'

  it('reads function names and folds recursion', () => {
    const stack = [
      `at x.wasm.blood$play_play.down$${hash}`,
      `at x.wasm.blood$play_play.down$${hash}`,
      `at x.wasm.blood$play_play.main_${hash}$${hash}`,
    ].join('\n')
    expect(readFrames(stack)).toStrictEqual([
      { name: 'down', times: 2 },
      { name: 'main', times: 1 },
    ])
  })

  it('names the trap by its code', () => {
    expect(describeCrash(4, new Error('unreachable')).trap).toBe('bounds_check')
    expect(describeCrash(0, new RangeError('deep')).trap).toBe('stack_overflow')
  })
})
