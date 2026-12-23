import type * as monaco from 'monaco-editor'
import type { Kind } from './completions'
import { shikiToMonaco } from '@shikijs/monaco'
import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import grammar from '../grammar/blood.tmLanguage.json'
import { complete, explain } from './completions'
import { format } from './format'

interface Palette {
  background: string
  foreground: string
  lineNumber: string
  muted: string
  red: string
  lineHighlight: string
  indentGuide: string
  comment: string
  keyword: string
  type: string
  function: string
  string: string
  constant: string
}

function editorTheme(name: string, type: 'light' | 'dark', palette: Palette) {
  function color(scope: string[], foreground: string, fontStyle?: string) {
    return { scope, settings: fontStyle ? { foreground, fontStyle } : { foreground } }
  }

  // the editor option for brackets does not reach a model made before the editor, so color them alike
  const brackets = Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map(level => [`editorBracketHighlight.foreground${level}`, palette.muted]),
  )

  return {
    name,
    type,
    colors: {
      'editor.background': palette.background,
      'editor.foreground': palette.foreground,
      'editorLineNumber.foreground': palette.lineNumber,
      'editorLineNumber.activeForeground': palette.muted,
      'editorCursor.foreground': palette.red,
      'editor.selectionBackground': `${palette.red}40`,
      'editor.lineHighlightBackground': palette.lineHighlight,
      'editorIndentGuide.background1': palette.indentGuide,
      'editorWidget.background': palette.background,
      'editorWidget.border': palette.lineNumber,
      'editorSuggestWidget.selectedBackground': `${palette.red}26`,
      'editorSuggestWidget.selectedForeground': palette.foreground,
      'editorSuggestWidget.highlightForeground': palette.red,
      'editorSuggestWidget.focusHighlightForeground': palette.red,
      // one quiet color for the icons, instead of monaco's blues and purples
      ...Object.fromEntries(['class', 'enumeratorMember', 'field', 'function', 'keyword', 'module', 'snippet', 'variable']
        .map(kind => [`symbolIcon.${kind}Foreground`, palette.muted])),
      ...brackets,
    },
    tokenColors: [
      color(['comment'], palette.comment, 'italic'),
      color(['keyword', 'storage'], palette.keyword),
      color(['entity.name.type', 'support.type'], palette.type),
      color(['entity.name.function'], palette.function),
      color(['string'], palette.string),
      color(['constant'], palette.constant),
      color(['entity.name.attribute', 'punctuation.definition.annotation'], palette.muted),
      color(['variable.interpolation', 'punctuation.section.embedded'], palette.type),
    ],
  }
}

export const DARK_THEME = 'bloodwork-dark'
export const LIGHT_THEME = 'bloodwork-light'

// monaco has no textmate support of its own. shiki runs blood's official grammar for it
export const highlighterReady = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  langs: [{ ...grammar, name: 'blood' }],
  themes: [
    editorTheme(DARK_THEME, 'dark', {
      background: '#0f0a0b',
      foreground: '#ece3e4',
      lineNumber: '#4f4044',
      muted: '#a08e91',
      red: '#ff4d5e',
      lineHighlight: '#ffffff06',
      indentGuide: '#ffffff0d',
      comment: '#7a686c',
      keyword: '#ff6b78',
      type: '#f2b36b',
      function: '#ffc4ca',
      string: '#b9d7a4',
      constant: '#e9a5d0',
    }),
    editorTheme(LIGHT_THEME, 'light', {
      background: '#fffbfb',
      foreground: '#23161a',
      lineNumber: '#c4b0b4',
      muted: '#7a6468',
      red: '#cf2238',
      lineHighlight: '#46000f08',
      indentGuide: '#46000f14',
      comment: '#8f7a7e',
      keyword: '#c01c34',
      type: '#9a5b0f',
      function: '#8e1f2f',
      string: '#3f6b2a',
      constant: '#9b2f7a',
    }),
  ],
})

let assists: monaco.IDisposable[] = []

function registerAssists({ languages }: typeof monaco) {
  const kinds: Record<Kind, monaco.languages.CompletionItemKind> = {
    keyword: languages.CompletionItemKind.Keyword,
    snippet: languages.CompletionItemKind.Snippet,
    module: languages.CompletionItemKind.Module,
    type: languages.CompletionItemKind.Class,
    function: languages.CompletionItemKind.Function,
    field: languages.CompletionItemKind.Field,
    variable: languages.CompletionItemKind.Variable,
    variant: languages.CompletionItemKind.EnumMember,
  }

  // your own names first, keywords and snippets last
  const order: Record<Kind, number> = { variable: 0, field: 0, variant: 0, function: 1, type: 2, module: 2, keyword: 3, snippet: 4 }

  // the editor can mount again, and a second provider would list everything twice
  for (const assist of assists)
    assist.dispose()

  const completion = languages.registerCompletionItemProvider('blood', {
    triggerCharacters: ['.'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      }

      return {
        suggestions: complete(model.getValue(), model.getOffsetAt(position)).map(({ label, kind, detail, snippet }) => ({
          label,
          detail,
          range,
          kind: kinds[kind],
          sortText: `${order[kind]}${label}`,
          insertText: snippet ?? label,
          insertTextRules: snippet ? languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
        })),
      }
    },
  })

  const hover = languages.registerHoverProvider('blood', {
    provideHover(model, position) {
      const found = explain(model.getValue(), model.getOffsetAt(position))

      return found && {
        contents: [{ value: `\`\`\`blood\n${found.code}\n\`\`\`` }],
        range: {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: found.from + 1,
          endColumn: found.to + 1,
        },
      }
    },
  })

  const formatting = languages.registerDocumentFormattingEditProvider('blood', {
    provideDocumentFormattingEdits: model => [{ range: model.getFullModelRange(), text: format(model.getValue()) }],
  })

  assists = [completion, hover, formatting]
}

export function registerBlood(instance: typeof monaco, highlighter: Awaited<typeof highlighterReady>) {
  instance.languages.register({ id: 'blood' })
  instance.languages.setLanguageConfiguration('blood', {
    comments: { lineComment: '//' },
    brackets: [
      ['(', ')'],
      ['[', ']'],
      ['{', '}'],
    ],
    autoClosingPairs: [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: '{', close: '}' },
      { open: '"', close: '"', notIn: ['string'] },
    ],
    indentationRules: {
      increaseIndentPattern: /\{\s*$/,
      decreaseIndentPattern: /^\s*\}/,
    },
  })
  shikiToMonaco(highlighter, instance)
  registerAssists(instance)
}
