// the compile service. on your machine it only listens on loopback, and only answers this machine:
// a website you happen to visit must not be able to compile things here. in the container only
// worker/ can reach it, so there it answers whatever that passes on
import type { IncomingMessage } from 'node:http'
import type { Compiler } from '#compiler/compile'
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { Data, Effect, Option, Schema } from 'effect'
import { createCompiler } from '#compiler/compile'
import { CompileRequestSchema, MAX_SOURCE_LENGTH } from '#lib/protocol'

const PORT = Number(process.env.COMPILER_PORT ?? 4041)
const CONTAINER = process.env.COMPILER_CONTAINER === 'true'
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`])
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]'])
// json escaping can blow the code up to six times its size
const MAX_BODY_BYTES = MAX_SOURCE_LENGTH * 6 + 1024
const MAX_WAITING = 8

class RequestError extends Data.TaggedError('RequestError')<{ status: number, message: string }> {}

let waiting = 0

// a rebound dns name shows up in host, another website shows up in origin
function isLocal({ headers }: IncomingMessage) {
  if (!HOSTS.has(headers.host ?? ''))
    return false

  return headers.origin === undefined || LOCAL.has(URL.parse(headers.origin)?.hostname ?? '')
}

function refuse(status: number, message: string) {
  return Effect.fail(new RequestError({ status, message }))
}

const readRequest = Effect.fn(function* (request: IncomingMessage) {
  const body = yield* Effect.tryPromise({
    try: async () => {
      const chunks: Buffer[] = []
      let size = 0

      for await (const chunk of request as AsyncIterable<Buffer>) {
        size += chunk.length

        if (size > MAX_BODY_BYTES)
          return null

        chunks.push(chunk)
      }

      return Buffer.concat(chunks).toString()
    },
    catch: () => new RequestError({ status: 400, message: 'Failed to read the request' }),
  })

  if (body === null) {
    return yield* refuse(413, 'That is too much code')
  }

  const input = Schema.decodeUnknownOption(Schema.fromJsonString(CompileRequestSchema))(body)

  if (Option.isNone(input)) {
    return yield* refuse(400, 'That is too much code, or not a compile request')
  }

  return input.value
})

const handle = Effect.fn(function* (compiler: Compiler, request: IncomingMessage) {
  if (!CONTAINER && !isLocal(request))
    return yield* refuse(403, 'Forbidden')

  if (request.method === 'GET' && request.url === '/health')
    return { ok: true }

  if (request.method !== 'POST' || request.url !== '/compile')
    return yield* refuse(404, 'Not found')

  if (request.headers['content-type'] !== 'application/json')
    return yield* refuse(415, 'Send json')

  const input = yield* readRequest(request)

  if (waiting >= MAX_WAITING)
    return yield* refuse(429, 'The compiler is busy, try again')

  waiting += 1

  return yield* compiler.compile(input).pipe(
    Effect.ensuring(Effect.sync(() => {
      waiting -= 1
    })),
  )
})

const main = Effect.fn(function* () {
  const compiler = yield* createCompiler(process.env.COMPILER_ROOT ?? path.resolve(import.meta.dirname, '..'))

  const server = createServer((request, response) => {
    function send(status: number, body: unknown) {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }

    Effect.runPromise(
      handle(compiler, request).pipe(
        Effect.match({
          onSuccess: result => send(200, result),
          onFailure: error => send(error._tag === 'RequestError' ? error.status : 500, { error: error.message }),
        }),
      ),
    ).catch((error: unknown) => {
      console.error(error)
      send(500, { error: 'The compiler failed, see its log' })
    })
  })

  const host = CONTAINER ? '0.0.0.0' : '127.0.0.1'

  server.listen(PORT, host)

  // node is pid 1 in there, which ignores sigterm unless asked, and the container is billed until it exits
  if (CONTAINER)
    process.once('SIGTERM', () => process.exit(0))

  yield* Effect.log(`compiler: blood ${compiler.version} on http://${host}:${PORT}`)

  // the first build compiles std and takes seconds, so pay for it before anyone presses run
  const code = 'pub fn main() {}\n'
  const results = yield* Effect.all([
    compiler.compile({ code, mode: 'dev' }),
    compiler.compile({ code, mode: 'release' }),
  ])

  yield* Effect.log(`compiler: ${results.every(result => result.ok) ? 'warm' : 'warm up failed'}`)
})

Effect.runPromise(main()).catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
