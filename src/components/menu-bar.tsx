import type { ReactNode } from 'react'
import type { Example, LinkShareUnion } from '#lib/types'
import { Effect } from 'effect'
import { useAtomValue } from 'jotai'
import { BookOpenIcon, DropletIcon, EllipsisIcon, LinkIcon, PencilIcon, ShareIcon, Trash2Icon, WandSparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useCodeStore } from '#lib/atoms/code'
import { editorAtom } from '#lib/atoms/globals'
import { compilerAtom } from '#lib/atoms/run'
import { EXAMPLES } from '#lib/examples'
import { useIsMobile } from '#lib/hooks'
import { copyLink } from '#lib/sharing'
import { AdaptivePanel, AdaptivePanelContent, AdaptivePanelTrigger } from './adaptive-panel'
import { AppearanceToggle } from './appearance-toggle'
import { RunControls } from './run-controls'
import { Button } from './ui/button'
import { Separator } from './ui/separator'

export function MenuBar() {
  const isMobile = useIsMobile()
  const { viewed } = useCodeStore()

  return (
    <div className="@container">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <div className="flex items-center gap-2">
          <MainMenu />
          <SharePanel />
          <ExamplesPanel />
        </div>

        <div className="flex items-center gap-2">
          {viewed && <EditButton />}

          {!isMobile && (
            <RunControls />
          )}
        </div>
      </div>
    </div>
  )
}

function MainMenu() {
  const { viewed, clearCode, restoreCode, code } = useCodeStore()
  const compiler = useAtomValue(compilerAtom)
  const mounted = useAtomValue(editorAtom)
  const [open, setOpen] = useState(false)

  function format() {
    setOpen(false)
    mounted?.editor.getAction('editor.action.formatDocument')?.run()
  }

  return (
    <AdaptivePanel popover={{ open, onOpenChange: setOpen }} drawer={{ open, onOpenChange: setOpen }}>
      <AdaptivePanelTrigger>
        <Button size="icon" variant="outline" aria-label="Toggle menu">
          <EllipsisIcon size={16} />
          <span className="sr-only">Menu</span>
        </Button>
      </AdaptivePanelTrigger>

      <AdaptivePanelContent popover={{ align: 'start' }}>
        <div className="flex flex-col gap-2">

          <div className="flex items-center justify-between">
            <h1 className="flex items-center gap-2">
              <DropletIcon size={16} className="fill-primary text-primary" />
              Bloodwork
            </h1>
            <AppearanceToggle />
          </div>

          <p className="text-xs text-muted-foreground">
            Unofficial playground for blood
            {compiler && ` ${compiler}`}
          </p>

          <Separator className="my-2" />

          <Button className="w-full" variant="outline" nativeButton={false} render={<a href="https://blood-lang.org" />}>
            <BookOpenIcon size={16} />
            Blood docs
          </Button>

          {!viewed && (
            <>
              <Separator className="my-2" />

              <Button className="w-full" variant="outline" onClick={format}>
                <WandSparklesIcon size={16} />
                Format code
              </Button>

              <AdaptivePanel>
                <AdaptivePanelTrigger>
                  <Button className="w-full" variant="destructive">
                    <Trash2Icon size={16} />
                    Clear code
                  </Button>
                </AdaptivePanelTrigger>
                <AdaptivePanelContent popover={{ align: 'start' }}>

                  <p>Are you sure you want to clear your code?</p>

                  <Separator />

                  <Button
                    className="w-full"
                    variant="destructive"
                    onClick={() => {
                      clearCode()
                      toast.success('Cleared code', {
                        action: { label: 'Undo', onClick: () => restoreCode(code) },
                      })
                    }}
                  >
                    Confirm
                  </Button>

                </AdaptivePanelContent>
              </AdaptivePanel>
            </>
          )}
        </div>
      </AdaptivePanelContent>
    </AdaptivePanel>
  )
}

function SharePanel() {
  const [title, setTitle] = useState('')

  return (
    <AdaptivePanel>
      <AdaptivePanelTrigger>
        <Button variant="outline">
          <ShareIcon size={16} />
          Share
        </Button>
      </AdaptivePanelTrigger>
      <AdaptivePanelContent popover={{ align: 'start' }}>
        <div className="flex flex-col gap-2">
          <h3>Link sharing</h3>

          <Separator className="my-2" />

          <ShareButton mode="full" title={title}>Full URL</ShareButton>

          <Separator className="my-2" />

          <label className="mb-2 flex items-center justify-between gap-4">
            <span>Title</span>
            <input
              type="text"
              placeholder="Shared code"
              className="min-w-0 text-right outline-none"
              value={title}
              onChange={e => setTitle(e.currentTarget.value)}
            />
          </label>

          <ShareButton mode="markdown" title={title}>Markdown</ShareButton>
          <ShareButton mode="html" title={title}>HTML</ShareButton>

        </div>
      </AdaptivePanelContent>
    </AdaptivePanel>
  )
}

function ShareButton({
  mode,
  children,
  title,
}: {
  mode: LinkShareUnion
  children: ReactNode
  title: string
}) {
  const { code } = useCodeStore()
  const compiler = useAtomValue(compilerAtom)

  return (
    <Button
      onClick={() => {
        Effect.runPromise(copyLink({ code, compiler, mode, title: title || 'Shared code' }))
          .then((res) => {
            toast.success(`Copied link (${mode}) to clipboard`)

            if (res.isLong) {
              setTimeout(() => {
                toast.warning(
                  'URL is longer than 2048 characters, which might cause issues in certain browsers',
                )
              }, 300)
            }
          })
          .catch((error) => {
            toast.error(error.message)
          })
      }}
      className="w-full"
      variant="outline"
    >
      <LinkIcon size={16} />
      {children}
    </Button>
  )
}

function ExamplesPanel() {
  const [open, setOpen] = useState(false)
  const { viewed, view } = useCodeStore()

  function pick(example: Example | null) {
    view(example && { ...example, compiler: null })
    setOpen(false)
  }

  return (
    <AdaptivePanel popover={{ open, onOpenChange: setOpen }} drawer={{ open, onOpenChange: setOpen }}>
      <AdaptivePanelTrigger>
        <Button variant="outline">
          <BookOpenIcon size={16} />
          <span className="sr-only @xl:not-sr-only">Examples</span>
        </Button>
      </AdaptivePanelTrigger>
      <AdaptivePanelContent popover={{ align: 'start' }}>
        <div className="flex flex-col gap-2">
          <h3>Examples</h3>

          <Separator className="my-2" />

          {viewed && (
            <>
              <Button className="w-full" variant="secondary" onClick={() => pick(null)}>
                Back to your code
              </Button>

              <Separator className="my-2" />
            </>
          )}

          {EXAMPLES.map(example => (
            <Button
              key={example.name}
              className="w-full"
              variant={viewed?.name === example.name ? 'secondary' : 'outline'}
              onClick={() => pick(example)}
            >
              {example.name}
            </Button>
          ))}
        </div>
      </AdaptivePanelContent>
    </AdaptivePanel>
  )
}

function EditButton() {
  const { keep, restoreCode } = useCodeStore()

  return (
    <Button
      variant="outline"
      onClick={() => {
        const replaced = keep()

        if (replaced !== null) {
          toast.success('Replaced your code', {
            duration: 10_000,
            action: { label: 'Undo', onClick: () => restoreCode(replaced) },
          })
        }
      }}
    >
      <PencilIcon size={16} />
      Edit
    </Button>
  )
}
