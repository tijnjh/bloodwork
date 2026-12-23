// blood has no formatter yet, so this is a small one: it indents, tidies blank lines and breaks
// long lines at brackets. outside strings and comments it only ever changes whitespace

const WIDTH = 80
const INDENT = '    '
/** past this many levels wrapping only makes it worse */
const DEEPEST = 10

interface Token {
  type: 'comment' | 'newline' | 'space' | 'string' | 'open' | 'close' | 'separator' | 'other'
  text: string
}

// a newline ends a statement in blood, so these are the lines that can only carry on the one before
const CONTINUES = /^(?:\.[a-z_]|&&|\|\||\?\?|[+*|]|- |(?:needs|fails|requires|ensures|where)\b)/
const CARRIES = /(?:&&|\|\||=>|->|[=+\-*/])$/

/** where the string at `from` ends, stepping over any strings inside its `${}` */
function endOfString(source: string, from: number) {
  // one for each string we are inside, with how deep we are in the braces of its `${}`
  const strings = [0]

  for (let index = from + 1; index < source.length; index++) {
    const character = source[index]
    const depth = strings.at(-1)!

    if (depth === 0) {
      if (character === '\\') {
        index++
      }
      else if (character === '"') {
        strings.pop()

        if (strings.length === 0)
          return index + 1
      }
      else if (source.startsWith('${', index)) {
        strings[strings.length - 1] = 1
        index++
      }
    }
    else if (character === '"') {
      strings.push(0)
    }
    else if (character === '{' || character === '}') {
      strings[strings.length - 1] = depth + (character === '{' ? 1 : -1)
    }
  }

  return source.length
}

/** the code as tokens, a line at a time. a string that spans lines stays in one of them */
function lines(source: string) {
  const pattern = /(\/\/.*)|(\n)|([^\S\n]+)|('(?:\\.[^'\n]*|[^'\\\n])')|([([{])|([)\]}])|([,;])|\w+|[^\s\w"'()[\]{},;/]+|./y
  const types = ['comment', 'newline', 'space', 'string', 'open', 'close', 'separator'] as const
  const found: Token[][] = [[]]

  for (let index = 0; index < source.length;) {
    let token: Token

    if (source[index] === '"') {
      token = { type: 'string', text: source.slice(index, endOfString(source, index)) }
    }
    else {
      pattern.lastIndex = index
      const match = pattern.exec(source)!
      token = { type: types.find((_, group) => match[group + 1] !== undefined) ?? 'other', text: match[0] }
    }

    index += token.text.length

    if (token.type === 'newline')
      found.push([])
    else
      found.at(-1)!.push(token)
  }

  return found
}

function join(tokens: Token[]) {
  return tokens.map(({ text }) => text).join('')
}

function trim(tokens: Token[]) {
  const from = tokens.findIndex(({ type }) => type !== 'space')

  return from < 0 ? [] : tokens.slice(from, tokens.findLastIndex(({ type }) => type !== 'space') + 1)
}

/** `head(a, b) tail` as `head(`, `a,`, `b`, `) tail`, at the brackets with the most in them */
function wrap(line: Token[]) {
  const opened: number[] = []
  let pairs: [from: number, to: number][] = []

  for (const [index, { type }] of line.entries()) {
    if (type === 'open') {
      opened.push(index)
    }
    else if (type === 'close' && opened.length > 0) {
      const from = opened.pop()!
      // only the outermost ones
      pairs = [...pairs.filter(([inner]) => inner < from), [from, index]]
    }
  }

  function itemsIn(from: number, to: number) {
    const items: Token[][] = [[]]
    let depth = 0
    let angle = 0

    for (const [index, token] of line.slice(from + 1, to).entries()) {
      items.at(-1)!.push(token)

      if (token.type === 'open') {
        depth++
      }
      else if (token.type === 'close') {
        depth--
      }
      else if (token.type === 'other') {
        // the commas in `Map<str, u64>` stay together, `a < b` has a space before it
        const arrowless = token.text.replace(/[-=]>/g, '')

        if (arrowless.startsWith('<') && /^\w/.test(line[from + index]?.text ?? ''))
          angle++

        angle = Math.max(0, angle - (arrowless.split('>').length - 1))
      }
      else if (depth === 0 && angle === 0 && (token.text === ',' || (token.text === ';' && line[from]!.text === '{'))) {
        items.push([])
      }
    }

    return items.filter(item => trim(item).length > 0)
  }

  const widest = pairs
    .map(([from, to]) => ({ from, to, size: join(line.slice(from + 1, to)).trim().length }))
    // breaking around next to nothing does not make anything shorter
    .filter(({ size }) => size > INDENT.length)
    .sort((a, b) => b.size - a.size)

  for (const { from, to } of widest) {
    const items = itemsIn(from, to)
    const before = line[from - 1]
    const isCall = before !== undefined && (before.type === 'close' || /[\w>]$/.test(before.text))

    // the parentheses in `(a || b) && c` are only there to group
    if (line[from]!.text === '{' || isCall || items.length > 1)
      return [line.slice(0, from + 1), ...items, line.slice(to)]
  }
}

export function format(source: string, width = WIDTH) {
  const out: string[] = []
  // for each bracket still open, the indent of the line that opened it
  const open: number[] = []
  let carried = false
  // last first, so wrapped lines can go back on top
  const queue = lines(source).reverse()

  while (queue.length > 0) {
    const line = trim(queue.pop()!)

    if (line.length === 0) {
      if (out.length > 0 && out.at(-1) !== '')
        out.push('')

      continue
    }

    const text = join(line)
    const closers = line.findIndex(({ type }) => type !== 'close' && type !== 'space')
    const leading = line.slice(0, closers < 0 ? line.length : closers).filter(({ type }) => type === 'close').length
    // closers line up with the line that opened them
    const indent = leading > 0
      ? open.at(-leading) ?? 0
      : (open.length > 0 ? open.at(-1)! + 1 : 0) + (carried || CONTINUES.test(text) ? 1 : 0)

    const code = line.filter(({ type }) => type !== 'comment')
    const isTooLong = indent * INDENT.length + join(trim(code)).length > width
    const wrapped = isTooLong && indent < DEEPEST && !text.includes('\n') ? wrap(line) : undefined

    if (wrapped) {
      queue.push(...wrapped.reverse())
      continue
    }

    out.push(INDENT.repeat(Math.min(indent, DEEPEST * 2)) + text)

    for (const { type } of line) {
      if (type === 'open')
        open.push(indent)
      else if (type === 'close')
        open.pop()
    }

    const last = code.findLast(({ type }) => type !== 'space')

    // a line with only a comment does not end anything
    if (last)
      carried = last.type === 'other' && CARRIES.test(last.text)
  }

  while (out.at(-1) === '')
    out.pop()

  return out.length > 0 ? `${out.join('\n')}\n` : ''
}
