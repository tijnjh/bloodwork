import type { LinkShareUnion } from './types'
import { Data, Effect, Match } from 'effect'
import { encode } from './codec'

export class CopyLinkError extends Data.TaggedError('CopyLinkError')<{ message: string }> {}

export const createShareUrl = Effect.fn(function* (code: string, compiler: string | null) {
  const url = new URL(location.origin)

  if (code)
    url.searchParams.set('b', yield* encode(code))
  if (compiler)
    url.searchParams.set('v', compiler)

  return url
})

export const createShareableString = Effect.fn(function* (
  url: URL,
  mode: LinkShareUnion,
  title: string,
) {
  const urlString = url.toString()

  return Match.value(mode).pipe(
    Match.when('full', () => urlString),
    Match.when('markdown', () => `[${title}](${urlString})`),
    Match.when('html', () => `<a href="${urlString}">${title}</a>`),
    Match.exhaustive,
  )
})

export const copyLink = Effect.fn(function* ({
  code,
  compiler,
  mode,
  title,
}: {
  code: string
  compiler: string | null
  mode: LinkShareUnion
  title: string
}) {
  const url = yield* createShareUrl(code, compiler)
  const shareableString = yield* createShareableString(url, mode, title)

  yield* Effect.tryPromise({
    try: () => navigator.clipboard.writeText(shareableString),
    catch: () => new CopyLinkError({ message: 'Failed to copy to clipboard' }),
  })

  return {
    isLong: url.toString().length > 2048,
  }
})
