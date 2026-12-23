import type * as monaco from 'monaco-editor'
import type { BuildMode } from '#lib/protocol'
import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'

export const modeAtom = atomWithStorage<BuildMode>('bloodwork:mode', 'dev', undefined, { getOnInit: true })

export const editorAtom = atom<{
  editor: monaco.editor.IStandaloneCodeEditor
  monaco: typeof monaco
} | null>(null)

/** the output overlay on a phone */
export const showOutputAtom = atom(false)
