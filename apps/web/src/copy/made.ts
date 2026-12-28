import type { Copy } from './copy.ts'
import type { Waiting } from './waiting.ts'

import { asWrittenNow } from './waiting.ts'

export interface Noted {
  person_id: string
  nth: number
  waiting: Waiting
}

export interface Notes {
  write: (noted: readonly Noted[]) => void
  read: () => Noted[]
  forget: (ids: readonly string[]) => void
}

const MADE = 'grotti_made '

export const isNote = (key: string | null): boolean => key?.startsWith(MADE) ?? false

const isNoted = (value: unknown): value is Noted => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('person_id' in value) ||
    !('nth' in value) ||
    !('waiting' in value)
  ) {
    return false
  }
  const { person_id, nth, waiting } = value
  if (
    typeof person_id !== 'string' ||
    typeof nth !== 'number' ||
    typeof waiting !== 'object' ||
    waiting === null
  ) {
    return false
  }
  const { id, operation, input, made_at, version }: Partial<Record<string, unknown>> = { ...waiting }

  return (
    [id, operation, made_at, version].every((part) => typeof part === 'string') &&
    typeof input === 'object' &&
    input !== null
  )
}

const asNoted = (text: string | null): Noted[] => {
  try {
    const noted: unknown = JSON.parse(text ?? 'null')

    return isNoted(noted) ? [noted] : []
  } catch {
    return []
  }
}

const trying = <Result>(work: () => Result, otherwise: Result): Result => {
  try {
    return work()
  } catch {
    return otherwise
  }
}

export const notesIn = (storage: () => Storage): Notes => ({
  write: (all) =>
    trying(() => {
      for (const noted of all) storage().setItem(`${MADE}${noted.waiting.id}`, JSON.stringify(noted))
    }, undefined),
  read: () =>
    trying(() => {
      const held = storage()

      return Object.keys(held)
        .filter(isNote)
        .flatMap((key) => asNoted(held.getItem(key)))
    }, []),
  forget: (ids) =>
    trying(() => {
      for (const id of ids) storage().removeItem(`${MADE}${id}`)
    }, undefined),
})

export const withNoted = (copy: Copy, noted: readonly Noted[], version: string): Copy => {
  const known = new Set(copy.waiting.map(({ id }) => id))
  const lost = noted
    .filter(({ person_id, waiting }) => person_id === copy.person?.id && !known.has(waiting.id))
    .toSorted(
      (one, other) =>
        Date.parse(one.waiting.made_at) - Date.parse(other.waiting.made_at) || one.nth - other.nth,
    )
    .map(({ waiting }) => asWrittenNow(waiting, version))

  return lost.length === 0 ? copy : { ...copy, waiting: [...copy.waiting, ...lost] }
}
