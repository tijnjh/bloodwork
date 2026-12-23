import { Data, Effect, pipe } from 'effect'
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { MAX_SOURCE_LENGTH } from './protocol'

export class EncodingError extends Data.TaggedError('EncodingError')<{ message: string }> {}

export function encode(str: string) {
  return Effect.try({
    try: () =>
      pipe(
        str,
        x => strToU8(x),
        x => deflateSync(x),
        x => Array.from(x, byte => String.fromCharCode(byte)).join(''),
        x => btoa(x),
        x => x.replaceAll('=', ''),
        x => x.replaceAll('+', '~'),
        x => x.replaceAll('/', '_'),
      ),
    catch: error => new EncodingError({ message: `failed to encode: ${error}` }),
  })
}

export class DecodingError extends Data.TaggedError('DecodingError')<{ message: string }> {}

// a short link can inflate to something huge, so it stops just past what fits
const MAX_BYTES = MAX_SOURCE_LENGTH * 3

export function decode(str: string) {
  return Effect.try({
    try: () => {
      const bytes = pipe(
        str,
        x => padBase64(x),
        x => x.replaceAll('~', '+'),
        x => x.replaceAll('_', '/'),
        x => atob(x),
        x => Uint8Array.from(x, c => c.charCodeAt(0)),
        x => inflateSync(x, { out: new Uint8Array(MAX_BYTES + 1) }),
      )
      const code = strFromU8(bytes)

      if (bytes.length > MAX_BYTES || code.length > MAX_SOURCE_LENGTH) {
        throw new Error('too large')
      }

      return code
    },
    catch: () => new DecodingError({ message: 'failed to decode' }),
  })
}

export function padBase64(input: string) {
  return input.padEnd(Math.ceil(input.length / 4) * 4, '=')
}
