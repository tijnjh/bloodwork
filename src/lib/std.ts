// the parts of blood's standard library that work in here, to suggest while you type. blood's own
// language server has no completion, so this is written down by hand, from `blood guide std`

/** name to signature */
export type Members = Record<string, string>

export interface Module {
  [name: string]: Module | string
}

export const STD: Module = {
  bytes: {
    Bytes: {
      new: '() -> Bytes',
      with_capacity: '(u64) -> Bytes',
    },
    of_str: '(str) -> Vec<u8>',
  },
  num: {
    parse_u64: '(str) -> u64 fails { Malformed, std.Overflow }',
    parse_i64: '(str) -> i64 fails { Malformed, std.Overflow }',
    parse_f64: '(str) -> f64 fails { Malformed }',
    min: '(T, T) -> T',
    max: '(T, T) -> T',
    clamp: '(x: T, lo: T, hi: T) -> T',
  },
  sys: {
    Clock: {},
    IoError: 'what writing can fail with',
    Stdio: {
      write_out: '([u8]) fails { std.sys.IoError }',
      eprintln: '(str)',
    },
  },
  text: {
    join: '(Vec<str>, str) -> str',
    show: '(T) -> str',
    push_u64: '(mut str, u64)',
    push_i64: '(mut str, i64)',
  },
}

const NUMBER: Members = {
  to_u8: '() -> u8',
  to_u64: '() -> u64',
  to_i64: '() -> i64',
  to_f64: '() -> f64',
}

export const METHODS: Record<string, Members> = {
  str: {
    len: '() -> u64',
    byte: '(u64) -> u8',
    is_empty: '() -> bool',
    starts_with: '(str) -> bool',
    ends_with: '(str) -> bool',
    contains: '(str) -> bool',
    find: '(str) -> u64 fails { NotFound }',
    push: '(str)',
    trim: '() -> str',
    split: '(str) -> Vec<str>',
    lines: '() -> Vec<str>',
    replace: '(str, str) -> str',
    chars: '() -> std.text.Chars',
    clone: '() -> str',
  },
  Vec: {
    len: '() -> u64',
    is_empty: '() -> bool',
    contains: '(T) -> bool',
    push: '(move T)',
    pop: '() -> T fails { NotFound }',
    clear: '()',
    sort: '()',
    get: '(u64) -> T fails { NotFound }',
    get_cloned: '(u64) -> Option<T>',
    slice: '(u64, u64) -> Vec<T>',
    clone: '() -> Vec<T>',
  },
  Map: {
    insert: '(move K, move V)',
    remove: '(K) -> Option<V>',
    len: '() -> u64',
    contains: '(K) -> bool',
    get: '(K) -> V fails { NotFound }',
    lookup: '(K) -> Option<V>',
  },
  Set: {
    insert: '(move T) -> bool',
    remove: '(T) -> bool',
    contains: '(T) -> bool',
    len: '() -> u64',
  },
  Option: {
    is_some: '() -> bool',
    is_none: '() -> bool',
    unwrap_or: '(move T) -> T',
    map: '((move T) -> U) -> Option<U>',
  },
  Result: {
    is_ok: '() -> bool',
    is_err: '() -> bool',
    ok: '() -> Option<T>',
    err: '() -> Option<E>',
  },
  Bytes: {
    push_byte: '(u8)',
    push_str: '(str)',
    push_bytes: '([u8])',
    push_u64: '(u64)',
    push_i64: '(i64)',
    len: '() -> u64',
    is_empty: '() -> bool',
    clear: '()',
    to_str: '() -> str fails { Malformed }',
  },
  ...Object.fromEntries(['u8', 'u16', 'u32', 'u64', 'i8', 'i16', 'i32', 'i64', 'f32', 'f64'].map(type => [type, NUMBER])),
}

/** what you call on the type itself */
export const CONSTRUCTORS: Record<string, Members> = {
  Vec: { new: '() -> Vec<T>', with_capacity: '(u64) -> Vec<T>' },
  Map: { new: '() -> Map<K, V>' },
  Set: { new: '() -> Set<T>' },
  Option: { Some: '(T)', None: '' },
  Result: { Ok: '(T)', Err: '(E)' },
}
