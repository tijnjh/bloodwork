// what to suggest at a place in a program. it reads your code with a few patterns rather than
// understanding it, so it knows the types you wrote down and the obvious ones, nothing deeper
import type { Members, Module } from './std'
import { CONSTRUCTORS, METHODS, STD } from './std'

export type Kind = 'keyword' | 'snippet' | 'module' | 'type' | 'function' | 'field' | 'variable' | 'variant'

export interface Suggestion {
  label: string
  kind: Kind
  /** shown next to it */
  detail?: string
  /** monaco snippet syntax, when it is more than the label */
  snippet?: string
}

const KEYWORDS = [
  'as',
  'break',
  'catch',
  'continue',
  'defer',
  'else',
  'enum',
  'ensures',
  'errdefer',
  'extern',
  'fail',
  'fails',
  'false',
  'fn',
  'for',
  'from',
  'if',
  'impl',
  'in',
  'is',
  'layer',
  'let',
  'linear',
  'loop',
  'match',
  'move',
  'mut',
  'needs',
  'priv',
  'provide',
  'pub',
  'requires',
  'return',
  'service',
  'struct',
  'trait',
  'true',
  'try',
  'type',
  'view',
  'where',
  'while',
]

const TYPES = ['bool', 'str', 'u8', 'u16', 'u32', 'u64', 'i8', 'i16', 'i32', 'i64', 'f32', 'f64', 'Vec', 'Map', 'Set', 'Option', 'Result', 'Box']

// `$` is a placeholder here, so blood's own has to be escaped
/* eslint-disable no-template-curly-in-string -- monaco's snippet syntax */
const SNIPPETS: Record<string, [detail: string, snippet: string]> = {
  main: ['where it starts', 'pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {\n\t$0\n}'],
  print: ['write a line', 'std.sys.Stdio.write_out("$1\\n")?$0'],
  interpolate: ['a value in a string', '\\${$1}$0'],
  fn: ['function', 'fn ${1:name}($2) -> ${3:u64} {\n\t$0\n}'],
  struct: ['struct', 'struct ${1:Name} {\n\t${2:field}: ${3:u64},$0\n}'],
  enum: ['enum', 'enum ${1:Name} {\n\t${2:First},\n\t${3:Second},$0\n}'],
  match: ['match', 'match ${1:value} {\n\t${2:pattern} => $3,\n\t_ => $0,\n}'],
  if: ['if', 'if ${1:condition} {\n\t$0\n}'],
  for: ['for over a range', 'for ${1:i} in ${2:0}..${3:10} {\n\t$0\n}'],
  service: ['service', 'service ${1:Name} {\n\tfn ${2:method}($3) -> ${4:u64}\n}$0'],
  layer: ['layer', 'layer ${1:Name}: ${2:Service} {\n\t$0\n}'],
  provide: ['hand out a service', 'provide { ${1:Layer} } {\n\t$0\n}'],
  try: ['handle a failure', 'try {\n\t$1\n} catch {\n\t_ => $0\n}'],
}
/* eslint-enable no-template-curly-in-string */

function members(all: Members, kind: Kind, detail = (signature: string) => signature): Suggestion[] {
  return Object.entries(all).map(([label, signature]) => ({ label, kind, detail: detail(signature) }))
}

/** code with comments and string contents blanked, so patterns do not match inside them */
function bare(code: string) {
  return code.replace(/\/\/.*|"(?:[^"\\\n]|\\.)*"/g, found => (found.startsWith('"') ? '""' : ''))
}

/** what is between the brace at `open` and the one closing it */
function block(code: string, open: number) {
  let depth = 0

  for (let index = open; index < code.length; index++) {
    if (code[index] === '{') {
      depth++
    }
    else if (code[index] === '}' && --depth === 0) {
      return code.slice(open + 1, index)
    }
  }

  return code.slice(open + 1)
}

/** `a, B { x: u8 }, C(u8)` as its parts */
function parts(body: string) {
  const found: string[] = []
  let depth = 0
  let current = ''

  for (const character of body) {
    if ('({[<'.includes(character)) {
      depth++
    }
    else if (')}]'.includes(character) || (character === '>' && !current.endsWith('-') && !current.endsWith('='))) {
      depth--
    }

    if (depth === 0 && (character === ',' || character === '\n')) {
      found.push(current)
      current = ''
    }
    else {
      current += character
    }
  }

  return [...found, current].map(part => part.trim()).filter(Boolean)
}

/** `view Vec<u64>` is a `Vec` */
function baseType(type: string) {
  return /^(?:(?:view|mut|move)\s+)*(?:std\.bytes\.)?(?<name>\w+)/.exec(type.trim())?.groups?.name
    ?? (type.trim().startsWith('[') ? 'Vec' : undefined)
}

function declarations(code: string) {
  function blocks(keyword: string) {
    const pattern = new RegExp(`\\b${keyword}\\s+(\\w+)(?:[^\\w{\\n][^{\\n]*)?\\{`, 'g')

    const found = new Map<string, string[]>()
    let end = 0

    for (const match of code.matchAll(pattern)) {
      // declarations do not nest, and skipping the ones inside keeps unclosed braces quick
      if (match.index < end)
        continue

      const open = match.index + match[0].length - 1
      const body = block(code, open)
      end = open + body.length
      found.set(match[1]!, parts(body))
    }

    return found
  }

  const structs = new Map([...blocks('struct')].map(([name, fields]) => [
    name,
    Object.fromEntries(fields.flatMap((field) => {
      const match = /^(?:(?:pub|priv)\s+)?(\w+)\s*:\s*([^=]+)/.exec(field)

      return match ? [[match[1]!, match[2]!.trim()]] : []
    })),
  ]))

  const enums = new Map([...blocks('enum')].map(([name, variants]) => [
    name,
    variants.flatMap(variant => /^\w+/.exec(variant)?.[0] ?? []),
  ]))

  const services = new Map([...blocks('service')].map(([name, lines]) => [
    name,
    Object.fromEntries(lines.flatMap((line) => {
      const match = /\bfn\s+(\w+)(.*)/.exec(line)

      return match ? [[match[1]!, match[2]!.replace(/[;={].*$/, '').trim()]] : []
    })),
  ]))

  const functions = [...code.matchAll(/^[\t ]*(?:pub[\t ]+)?fn[\t ]+(?:(\w+)\.)?(\w+)((?:[^\w{\n][^{\n]*)?)\{/gm)]
    .map(([, owner, name, signature]) => ({ owner, name: name!, signature: signature!.trim() }))

  const layers = [...code.matchAll(/\blayer\s+(\w+)/g)].map(match => match[1]!)
  const aliases = [...code.matchAll(/\btype\s+(\w+)/g)].map(match => match[1]!)

  return { structs, enums, services, functions, layers, aliases }
}

type Declarations = ReturnType<typeof declarations>

/** every name bound by `let`, `for` or a parameter, with its type when that is easy to see */
function variables(code: string, { structs, functions }: Declarations) {
  const found: [at: number, name: string, type: string | undefined][] = []

  function typeOfValue(value: string) {
    if (value.startsWith('"'))
      return 'str'

    if (value.startsWith('['))
      return 'Vec'

    const number = /^-?\d[\d_]*(?:\.\d+)?(?<suffix>[iuf]\d+)?\b/.exec(value)

    if (number)
      return number.groups?.suffix ?? (number[0].includes('.') ? 'f64' : 'u64')

    const called = /^(\w+)\s*\(/.exec(value)?.[1]
    const signature = functions.find(({ owner, name }) => !owner && name === called)?.signature
    const [head = ''] = signature?.split(/\b(?:needs|fails)\b/) ?? []

    // the last arrow, closures among the parameters have their own
    if (head.includes('->'))
      return baseType(head.slice(head.lastIndexOf('->') + 2))

    const built = /^(?:std\.bytes\.)?(\w+)\s*(?:\.(?:new|with_capacity)\b|\{)/.exec(value)?.[1]

    return built && (structs.has(built) || built in METHODS) ? built : undefined
  }

  for (const { index, 1: name, 2: type, 3: value } of code.matchAll(/\blet\s+(\w+)[\t ]*(?::([^=\n]+))?(?:=(.*))?/g)) {
    found.push([index, name!, type ? baseType(type) : typeOfValue(value?.trim() ?? '')])
  }

  for (const { index, 1: name } of code.matchAll(/\bfor\s+(\w+)\s+in\b/g)) {
    found.push([index, name!, undefined])
  }

  for (const { index, 1: list } of code.matchAll(/\bfn\s+[\w.]+(?:\s*<[^>\n]*>)?\s*\(((?:[^()]|\([^()]*\)){0,500})\)/g)) {
    for (const part of parts(list!)) {
      const match = /^(?:(?:mut|move)\s+)?(\w+)\s*:(.+)$/.exec(part)

      if (match) {
        found.push([index, match[1]!, baseType(match[2]!)])
      }
    }
  }

  return new Map(found.sort(([a], [b]) => a - b).map(([, name, type]) => [name, type]))
}

function inModule(path: string[]): Suggestion[] {
  let at: Module | string | undefined = STD

  for (const name of path) {
    at = typeof at === 'object' ? at[name] : undefined
  }

  if (typeof at !== 'object') {
    return []
  }

  return Object.entries(at).map(([label, value]) => {
    if (typeof value === 'object') {
      return { label, kind: /^[A-Z]/.test(label) ? 'type' : 'module' }
    }

    return { label, kind: value.startsWith('(') ? 'function' : 'type', detail: value }
  })
}

/** after `something.`, where `seen` is the code that names are taken from */
function afterDot(path: string[], code: string, seen = code, guess = true): Suggestion[] {
  const [first, ...rest] = path

  if (first === 'std') {
    return inModule(rest)
  }

  const declared = declarations(code)
  const known = variables(seen, declared)
  const name = path.at(-1)!

  function methodsOf(type: string): Suggestion[] {
    const own = declared.functions.filter(({ owner }) => owner === type)

    return [
      ...members(declared.structs.get(type) ?? {}, 'field'),
      ...own.map(({ name, signature }): Suggestion => ({ label: name, kind: 'function', detail: signature })),
      ...members(METHODS[type] ?? {}, 'function'),
    ]
  }

  if (path.length === 1) {
    const variants = declared.enums.get(name)

    if (variants)
      return variants.map(label => ({ label, kind: 'variant' }))

    const service = declared.services.get(name)

    if (service)
      return members(service, 'function')

    if (declared.structs.has(name) || name in CONSTRUCTORS)
      return [...members(CONSTRUCTORS[name] ?? {}, 'function'), ...methodsOf(name).filter(({ kind }) => kind === 'function' && !(name in METHODS))]
  }

  // `row.cells.` follows the fields written in the structs
  let type = known.get(first!)

  for (const field of rest) {
    const written: string | undefined = type ? declared.structs.get(type)?.[field] : undefined
    type = written ? baseType(written) : undefined
  }

  const found = type ? methodsOf(type) : []

  if (found.length > 0 || !guess) {
    return found
  }

  // no idea what it is, so offer what the common types have and say which
  return ['str', 'Vec', 'Map', 'Option'].flatMap(type => members(METHODS[type]!, 'function', signature => `${type} ${signature}`))
}

/** inside `needs {`, `fails {` or `provide {` */
function inRow(row: string, code: string): Suggestion[] {
  const { services, enums, layers } = declarations(code)

  function names(all: Iterable<string>): Suggestion[] {
    return [...all].map(label => ({ label, kind: 'type' }))
  }

  if (row === 'needs')
    return names(['std.sys.Stdio', 'std.sys.Clock', ...services.keys()])

  if (row === 'fails')
    return names(['std.sys.IoError', ...enums.keys()])

  return names(layers)
}

function anywhere(code: string): Suggestion[] {
  const declared = declarations(code)
  const { structs, enums, services, functions, layers, aliases } = declared

  function of(kind: Kind, labels: Iterable<string>): Suggestion[] {
    return [...labels].map(label => ({ label, kind }))
  }

  return [
    ...[...variables(code, declared)].map(([label, type]): Suggestion => ({ label, kind: 'variable', detail: type })),
    ...functions.filter(({ owner }) => !owner).map(({ name, signature }): Suggestion => ({ label: name, kind: 'function', detail: signature })),
    ...of('type', [...structs.keys(), ...enums.keys(), ...services.keys(), ...layers, ...aliases, ...TYPES]),
    { label: 'std', kind: 'module' },
    // a keyword with a snippet is listed once, as the snippet
    ...of('keyword', KEYWORDS.filter(word => !(word in SNIPPETS))),
    ...Object.entries(SNIPPETS).map(([label, [detail, snippet]]): Suggestion => ({ label, kind: 'snippet', detail, snippet })),
  ]
}

/** `line` ends in a comment, or in a string outside of `${}` */
function isQuiet(line: string) {
  const open = line.replace(/\$\{[^{}"]*\}/g, '').replace(/\\./g, '').replace(/"[^"]*"/g, '')
  const quoted = open.includes('"') ? open.slice(open.indexOf('"')) : undefined

  return quoted === undefined ? open.includes('//') : !quoted.includes('${')
}

/** what could go at `offset`, before filtering by what is typed there */
export function complete(source: string, offset: number): Suggestion[] {
  const start = source.lastIndexOf('\n', offset - 1) + 1
  const line = source.slice(start, offset).replace(/\$\{[^{}"]*\}/g, '')

  // nothing to say in a comment or a string
  if (isQuiet(source.slice(start, offset))) {
    return []
  }

  const typed = /\w*$/.exec(line)![0]
  const before = line.slice(0, line.length - typed.length)

  // a number, or a name you are making up
  if (/^\d/.test(typed) || /\b(?:let|fn|struct|enum|service|layer|type)\s+$/.test(before) || before.endsWith('..')) {
    return []
  }

  // the word being typed is not a name yet
  const code = bare(source.slice(0, offset - typed.length) + source.slice(offset))
  const path = /(?:[a-z_]\w*\.)+$/i.exec(before)?.[0]

  if (path) {
    return afterDot(path.slice(0, -1).split('.'), code)
  }

  if (before.endsWith('.')) {
    // `.Some` on its own names a variant, after `)` or `]` it is a method
    return /[)\]"]\.$/.test(before)
      ? ['str', 'Vec', 'Option'].flatMap(type => members(METHODS[type]!, 'function', signature => `${type} ${signature}`))
      : ['Some', 'None', 'Ok', 'Err', ...[...declarations(code).enums.values()].flat()].map(label => ({ label, kind: 'variant' }))
  }

  const row = /\b(needs|fails|provide)\s*\{[^{}]*$/.exec(before)?.[1]

  return row ? inRow(row, code) : anywhere(code)
}

function outline(head: string, lines: string[]) {
  return `${head} {\n${lines.map(line => `    ${line}`).join('\n')}\n}`
}

function declaration(name: string, { structs, enums, services }: Declarations) {
  const fields = structs.get(name)

  if (fields)
    return outline(`struct ${name}`, Object.entries(fields).map(([field, type]) => `${field}: ${type},`))

  const variants = enums.get(name)

  if (variants)
    return outline(`enum ${name}`, variants.map(variant => `${variant},`))

  const methods = services.get(name)

  return methods && outline(`service ${name}`, Object.entries(methods).map(([method, signature]) => `fn ${method}${signature}`))
}

/** what the name at `offset` is, as a bit of blood, when that can be told without guessing */
export function explain(source: string, offset: number) {
  const start = source.lastIndexOf('\n', offset - 1) + 1
  const newline = source.indexOf('\n', offset)
  const end = newline < 0 ? source.length : newline
  const head = /\w*$/.exec(source.slice(start, offset))![0]
  const from = offset - head.length
  const word = head + /^\w*/.exec(source.slice(offset, end))![0]
  const before = source.slice(start, from)

  if (!word || /^\d/.test(word) || isQuiet(before)) {
    return
  }

  const code = bare(source)
  // up to this line, so a name used again further down does not count
  const seen = bare(source.slice(0, end))
  const path = /(?:[a-z_]\w*\.)+$/i.exec(before)?.[0]
  const declared = declarations(code)

  function described() {
    if (path) {
      const member = afterDot(path.slice(0, -1).split('.'), code, seen, false).find(({ label }) => label === word)

      if (member?.kind === 'variant')
        return `${path}${word}`

      if (member?.detail === undefined)
        return

      return member.kind === 'function' ? `fn ${word}${member.detail}` : member.kind === 'field' ? `${word}: ${member.detail}` : undefined
    }

    // `.Some` and the like, which could be anybody's
    if (before.endsWith('.'))
      return

    const type = variables(seen, declared).get(word)

    if (type)
      return `${word}: ${type}`

    const written = declared.functions.find(({ owner, name }) => !owner && name === word)

    return written ? `fn ${word}${written.signature}` : declaration(word, declared)
  }

  const found = described()

  return found === undefined ? undefined : { code: found, from: from - start, to: from - start + word.length }
}
