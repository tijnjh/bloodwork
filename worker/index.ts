// the public side of bloodwork.tijn.dev. the pages are static files, so only /api/compile ends up
// here, and is passed on to compiler/ running in a container with no network
import { DurableObject } from 'cloudflare:workers'

const PORT = 4041
/** how long the container stays up after the last compile, it is billed while it does */
const IDLE_MS = 5 * 60 * 1000
const START_TIMEOUT_MS = 60_000
const POLL_MS = 250

function refuse(status: number, error: string) {
  return Response.json({ error }, { status })
}

export class Compiler extends DurableObject<Env> {
  // everyone who arrives while it starts waits for the same start
  private starting: Promise<void> | undefined

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)

    // a timeout does not survive the object restarting, like after a deploy
    if (ctx.container?.running) {
      void ctx.blockConcurrencyWhile(() => ctx.container!.setInactivityTimeout(IDLE_MS))
    }
  }

  async fetch(request: Request) {
    try {
      this.starting ??= this.start().finally(() => {
        this.starting = undefined
      })
      await this.starting

      return await this.ctx.container!.getTcpPort(PORT).fetch('http://compiler/compile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: request.body,
      })
    }
    catch (error) {
      console.error(error)
      return refuse(503, 'The compiler is waking up, try again in a moment')
    }
  }

  private async start() {
    const container = this.ctx.container!
    const image = container.images.compiler!

    // a deploy leaves a running container alone, so one from the image before has to go
    if (container.running) {
      const running = (await container.inspect())?.image

      // it is empty while still starting
      if (running && running !== image)
        await container.destroy()
    }

    if (!container.running) {
      // no monitor(): while one is pending the object stays in memory, and the idle timeout only starts
      // once it leaves
      container.start({ image, instance: 'standard-1', enableInternet: false })
    }

    await container.setInactivityTimeout(IDLE_MS)

    const port = container.getTcpPort(PORT)
    const deadline = Date.now() + START_TIMEOUT_MS

    while (container.running && Date.now() < deadline) {
      try {
        const response = await port.fetch('http://compiler/health', { signal: AbortSignal.timeout(1000) })
        await response.body?.cancel()

        if (response.ok)
          return
      }
      catch {
        // nothing is listening yet
      }

      await scheduler.wait(POLL_MS)
    }

    throw new Error('the compiler container did not start')
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (request.method !== 'POST' || url.pathname !== '/api/compile')
      return refuse(404, 'Not found')

    // another website must not get to spend the compiler from its visitors' browsers
    const origin = request.headers.get('origin')

    if (origin !== null && origin !== url.origin)
      return refuse(403, 'Forbidden')

    if (request.headers.get('content-type') !== 'application/json')
      return refuse(415, 'Send json')

    const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })

    if (!success)
      return refuse(429, 'That is a lot of compiling, try again in a minute')

    return env.COMPILER.getByName('compiler').fetch(request)
  },
} satisfies ExportedHandler<Env>
