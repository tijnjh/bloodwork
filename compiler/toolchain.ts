import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'

function onPath(name: string) {
  return (process.env.PATH ?? '')
    .split(path.delimiter)
    .map(directory => path.join(directory, name))
    .find(candidate => existsSync(candidate))
}

export function findBlood() {
  const installed = path.join(homedir(), '.blood/bin/blood')
  const found = process.env.BLOOD ?? onPath('blood') ?? (existsSync(installed) ? installed : undefined)

  if (!found) {
    throw new Error('blood was not found. install it, or set BLOOD=/path/to/blood')
  }

  return found
}

export function bloodVersion(blood: string) {
  const output = execFileSync(blood, ['-V'], { encoding: 'utf8' })

  return /blood (?<version>\S+)/.exec(output)?.groups?.version ?? 'unknown'
}

// rustup ships lld as rust-lld, which saves installing llvm just for this
function rustLld() {
  const toolchains = path.join(homedir(), '.rustup/toolchains')

  if (!existsSync(toolchains)) {
    return undefined
  }

  for (const toolchain of readdirSync(toolchains)) {
    const libraries = path.join(toolchains, toolchain, 'lib/rustlib')
    const hosts = existsSync(libraries) ? readdirSync(libraries) : []

    for (const host of hosts) {
      const candidate = path.join(libraries, host, 'bin/rust-lld')

      if (existsSync(candidate)) {
        return candidate
      }
    }
  }

  return undefined
}

/** a shell script blood can run as `wasm-ld` */
export function wasmLdScript() {
  const own = process.env.BLOOD_WASM_LD ?? onPath('wasm-ld')

  if (own) {
    return `#!/bin/sh\nexec '${own}' "$@"\n`
  }

  const lld = rustLld()

  if (!lld) {
    throw new Error('wasm-ld was not found. `brew install lld`, or set BLOOD_WASM_LD')
  }

  return `#!/bin/sh\nexec '${lld}' -flavor wasm "$@"\n`
}

function quote(directory: string) {
  return JSON.stringify(realpathSync(directory))
}

/**
 * compiling runs code from the program (`@derive`), so on macos it gets no network, can only write
 * inside `work`, and cannot read your files. on linux a container has to do that job
 */
export function sandboxProfile(work: string) {
  const readable = [work, path.join(homedir(), '.blood'), path.join(homedir(), '.rustup/toolchains')]
    .flatMap(directory => (existsSync(directory) ? [`(subpath ${quote(directory)})`] : []))
    .join(' ')

  return `(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* (subpath ${quote(work)}) (literal "/dev/null"))
(deny file-read-data (subpath "/Users") (subpath "/private/tmp") (subpath "/Volumes"))
(allow file-read-data ${readable})
`
}
