import type { Copy } from './copy.ts'
import type { Waiting } from './waiting.ts'

import { asWrittenNow } from './waiting.ts'

export interface Noted {
  person_id: string
  waiting: Waiting
}

export interface Notes {
  write: (noted: readonly Noted[]) => void
  read: () => Noted[]
  forget: (ids: readonly string[]) => void
}

const MADE = 'grotti_made '

const asNoted = (text: string | null): Noted[] => {
  try {
    const noted: Noted | null = JSON.parse(text ?? 'null')

    return noted === null ? [] : [noted]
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
        .filter((key) => key.startsWith(MADE))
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
    .map(({ waiting }) => asWrittenNow(waiting, version))
    .toSorted((one, other) => Date.parse(one.made_at) - Date.parse(other.made_at))

  return lost.length === 0 ? copy : { ...copy, waiting: [...copy.waiting, ...lost] }
}
