import type * as monaco from 'monaco-editor'
import MonacoEditor from '@monaco-editor/react'
import { useAtomValue, useSetAtom } from 'jotai'
import { useTheme } from 'next-themes'
import { Suspense, use, useEffect } from 'react'
import { useCodeStore } from '#lib/atoms/code'
import { editorAtom } from '#lib/atoms/globals'
import { runAtom } from '#lib/atoms/run'
import { DARK_THEME, highlighterReady, LIGHT_THEME, registerBlood } from '#lib/blood'
import { checkAtom, useCheck } from '#lib/check'
import { MenuBar } from './menu-bar'

export function Editor() {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <MenuBar />

      <div className="relative isolate min-h-0 flex-1">
        <Suspense>
          <BloodEditor />
        </Suspense>
      </div>
    </div>
  )
}

function BloodEditor() {
  const highlighter = use(highlighterReady)
  const { code, viewed, setCode } = useCodeStore()
  const { resolvedTheme } = useTheme()

  useMarkers(code)
  const check = useCheck()

  const setEditor = useSetAtom(editorAtom)

  return (
    <MonacoEditor
      className="absolute inset-0"
      theme={resolvedTheme === 'dark' ? DARK_THEME : LIGHT_THEME}
      language="blood"
      beforeMount={instance => registerBlood(instance as unknown as typeof monaco, highlighter)}
      onMount={(editor, instance) => setEditor({
        editor: editor as unknown as monaco.editor.IStandaloneCodeEditor,
        monaco: instance as unknown as typeof monaco,
      })}
      onChange={(value) => {
        if (value === undefined)
          return

        setCode(value)
        check(value)
      }}
      value={code}
      options={{
        readOnly: Boolean(viewed),
        readOnlyMessage: { value: 'Press edit to make this your code' },
        // examples are read only, and monaco hides underlines in those by default
        renderValidationDecorations: 'on',
        overviewRulerLanes: 0,
        overviewRulerBorder: false,
        automaticLayout: true,
        cursorBlinking: 'smooth',
        smoothScrolling: true,
        fontSize: 13,
        minimap: { enabled: false },
        tabSize: 4,
        tabCompletion: 'on',
        // so enter at the end of a line stays a new line
        acceptSuggestionOnEnter: 'smart',
        fontFamily: 'MonoLisaCode',
        fontLigatures: true,
        fixedOverflowWidgets: true,
      }}
    />
  )
}

/** underlines what the compiler refused and says why after the line, until the code it saw changes */
function useMarkers(code: string) {
  const mounted = useAtomValue(editorAtom)
  const run = useAtomValue(runAtom)
  const checked = useAtomValue(checkAtom)

  useEffect(() => {
    const model = mounted?.editor.getModel()

    if (!mounted || !model)
      return

    const { MarkerSeverity, editor } = mounted.monaco
    const compiled = (run.phase === 'running' || run.phase === 'done') && run.code === code ? run.result : undefined
    const diagnostics = compiled?.diagnostics ?? (checked?.code === code ? checked.diagnostics : [])

    const placed = diagnostics.flatMap(({ line, column = 1, message, severity }) =>
      line === undefined || line > model.getLineCount() ? [] : [{ line, column, message, severity }])

    editor.setModelMarkers(model, 'blood', placed.map(({ line, column, message, severity }) => ({
      message,
      severity: severity === 'error' ? MarkerSeverity.Error : MarkerSeverity.Warning,
      startLineNumber: line,
      startColumn: column,
      endLineNumber: line,
      endColumn: model.getWordAtPosition({ lineNumber: line, column })?.endColumn ?? column + 1,
    })))

    // one a line, the rest are in the hover and the output
    const lines = new Map(placed.toReversed().map(diagnostic => [diagnostic.line, diagnostic]))

    const notes = mounted.editor.createDecorationsCollection([...lines.values()].map(({ line, message, severity }) => {
      const end = model.getLineMaxColumn(line)
      const [summary = ''] = message.split('\n')

      return {
        range: { startLineNumber: line, startColumn: end, endLineNumber: line, endColumn: end },
        options: {
          showIfCollapsed: true,
          after: {
            content: `\u00A0\u00A0\u00A0\u00A0${summary}`,
            inlineClassName: `diagnostic-note diagnostic-note-${severity}`,
            inlineClassNameAffectsLetterSpacing: true,
            cursorStops: editor.InjectedTextCursorStops.None,
          },
        },
      }
    }))

    return () => notes.clear()
  }, [mounted, run, checked, code])
}
