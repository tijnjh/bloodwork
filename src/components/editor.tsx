import type * as monaco from 'monaco-editor'
import MonacoEditor from '@monaco-editor/react'
import { useAtomValue, useSetAtom } from 'jotai'
import { useTheme } from 'next-themes'
import { Suspense, use, useEffect } from 'react'
import { useCodeStore } from '#lib/atoms/code'
import { editorAtom } from '#lib/atoms/globals'
import { runAtom } from '#lib/atoms/run'
import { DARK_THEME, highlighterReady, LIGHT_THEME, registerBlood } from '#lib/blood'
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
      onChange={value => value !== undefined && setCode(value)}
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

/** underlines what the compiler refused, until the code it saw changes */
function useMarkers(code: string) {
  const mounted = useAtomValue(editorAtom)
  const run = useAtomValue(runAtom)

  useEffect(() => {
    const model = mounted?.editor.getModel()

    if (!mounted || !model)
      return

    const isFresh = (run.phase === 'running' || run.phase === 'done') && run.code === code
    const diagnostics = isFresh ? run.result.diagnostics : []

    mounted.monaco.editor.setModelMarkers(model, 'blood', diagnostics.flatMap(({ line, column = 1, message, severity }) => {
      if (line === undefined || line > model.getLineCount())
        return []

      const word = model.getWordAtPosition({ lineNumber: line, column })

      return {
        message,
        severity: severity === 'error' ? mounted.monaco.MarkerSeverity.Error : mounted.monaco.MarkerSeverity.Warning,
        startLineNumber: line,
        startColumn: column,
        endLineNumber: line,
        endColumn: word?.endColumn ?? column + 1,
      }
    }))
  }, [mounted, run, code])
}
