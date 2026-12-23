import type { ClassValue } from 'clsx'
import { clsx } from 'clsx'
import { Effect } from 'effect'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const localStore = Effect.fn(function* <T>(key: string, newValue?: T) {
  if (newValue !== undefined) {
    localStorage.setItem(key, JSON.stringify(newValue))
  }

  const item = localStorage.getItem(key)

  if (!item) {
    return yield* Effect.fail(new Error(`failed to find item with key ${key}`))
  }

  return JSON.parse(item) as T
})

export function extractCodeParams() {
  const params = new URL(location.href).searchParams

  const b = params.get('b')
  const v = params.get('v')

  return { b, v }
}
