import type { Viewed } from '#lib/types'
import { Effect } from 'effect'
import { atom, useAtomValue, useSetAtom } from 'jotai'
import { EXAMPLES } from '#lib/examples'
import { localStore } from '#lib/utils'

const STORAGE_KEY = 'bloodwork:draft'

function initialCode() {
  const stored = Effect.runSyncExit(localStore<string>(STORAGE_KEY))

  return stored._tag === 'Success' ? stored.value : EXAMPLES[0].code
}

const savedAtom = atom(initialCode())
export const viewedAtom = atom<Viewed | null>(null)

export const currentAtom = atom((get) => {
  const viewed = get(viewedAtom)

  return { code: viewed?.code ?? get(savedAtom), sharedFrom: viewed?.compiler ?? null }
})

const saveAtom = atom(null, (_get, set, code: string) => {
  set(savedAtom, code)
  Effect.runSync(localStore(STORAGE_KEY, code))
})

// monaco reports a change for code we put in a read only editor too, which must not be saved
const editAtom = atom(null, (get, set, code: string) => {
  if (!get(viewedAtom))
    set(saveAtom, code)
})

function leaveLink() {
  history.replaceState(null, '', location.pathname)
}

const viewAtom = atom(null, (_get, set, viewed: Viewed | null) => {
  if (viewed?.name !== null)
    leaveLink()

  set(viewedAtom, viewed)
})

/** makes what you are looking at your code, and returns what that replaced */
const keepAtom = atom(null, (get, set) => {
  const viewed = get(viewedAtom)
  const replaced = get(savedAtom)

  if (!viewed)
    return null

  leaveLink()
  set(saveAtom, viewed.code)
  set(viewedAtom, null)

  const isWorthKeeping = replaced.trim() !== ''
    && replaced !== viewed.code
    && !EXAMPLES.some(example => example.code === replaced)

  return isWorthKeeping ? replaced : null
})

export function useCodeStore() {
  const saved = useAtomValue(savedAtom)
  const viewed = useAtomValue(viewedAtom)
  const save = useSetAtom(saveAtom)

  return {
    code: viewed?.code ?? saved,
    viewed,
    setCode: useSetAtom(editAtom),
    restoreCode: save,
    clearCode: () => save(''),
    view: useSetAtom(viewAtom),
    keep: useSetAtom(keepAtom),
  }
}
