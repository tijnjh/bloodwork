import type { ToasterProps } from 'sonner'
import { Effect } from 'effect'
import { useAtom } from 'jotai'
import { ChevronUpIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useEffect } from 'react'
import { toast, Toaster } from 'sonner'
import { useEventListener } from 'usehooks-ts'
import { Console } from '#components/console'
import { Editor } from '#components/editor'
import { Output } from '#components/output'
import { RunControls } from '#components/run-controls'
import { Button } from '#components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '#components/ui/resizable'
import { useCodeStore } from '#lib/atoms/code'
import { showOutputAtom } from '#lib/atoms/globals'
import { decode } from '#lib/codec'
import { useIsMobile } from '#lib/hooks'
import { useRunner } from '#lib/runner'
import { cn, extractCodeParams } from '#lib/utils'

export function App() {
  const { view } = useCodeStore()
  const { run } = useRunner()

  const isMobile = useIsMobile()

  const { resolvedTheme } = useTheme()

  const [showOutput, setShowOutput] = useAtom(showOutputAtom)

  useEffect(() => {
    const { b, v } = extractCodeParams()

    if (!b)
      return

    const decoded = Effect.runSyncExit(decode(b))

    if (decoded._tag === 'Failure') {
      toast.error('This link is broken', { id: 'broken-link' })
      console.error(decoded.cause)
      return
    }

    view({ name: null, code: decoded.value, compiler: v })
  // eslint-disable-next-line react/exhaustive-deps
  }, [])

  // captured, so monaco does not insert a line first
  useEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'Enter')) {
      e.preventDefault()
      e.stopPropagation()
      run()

      if (isMobile)
        setShowOutput(true)
    }
  }, undefined, { capture: true })

  return (
    <>
      {!isMobile
        ? (
            <ResizablePanelGroup>
              <ResizablePanel minSize="30%">
                <Editor />
              </ResizablePanel>

              <ResizableHandle className="transition-colors hover:bg-primary focus-visible:bg-primary" />

              <ResizablePanel minSize="20%">
                <div className="flex h-full flex-col">
                  <Output className="min-h-0 grow" />
                  <Console />
                </div>
              </ResizablePanel>
            </ResizablePanelGroup>
          )
        : (
            <>
              <div className="grid h-dvh grid-rows-[minmax(0,1fr)_min-content]">
                <Editor />

                <div className="flex items-center justify-between border-t bg-background p-4">
                  <Button variant="outline" onClick={() => setShowOutput(prev => !prev)}>
                    <div className={cn('transition-transform', showOutput && 'rotate-x-180')}>
                      <ChevronUpIcon />
                    </div>
                    Output
                  </Button>
                  <RunControls />
                </div>
              </div>

              {showOutput && (
                <div className="fixed top-17 bottom-17 isolate flex w-full flex-col">
                  <Output className="min-h-0 grow" />
                  <Console />
                </div>
              )}
            </>
          )}

      <Toaster
        richColors
        position={isMobile ? 'top-center' : 'bottom-right'}
        theme={resolvedTheme as ToasterProps['theme']}
      />
    </>
  )
}
