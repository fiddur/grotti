import type { Item } from '@grotti/shared'

import { lastPutOff } from './later.ts'

export interface Trip {
  person_id: string
  began_at: string
  touched_at: number
}

export const UNTOUCHED = 3 * 60 * 60 * 1000

export const TRIPS = 'grotti_shopping'

const HINTED = 'grotti_shopping_hint_hold'

const isTrip = (value: unknown): value is Trip =>
  typeof value === 'object' &&
  value !== null &&
  'person_id' in value &&
  typeof value.person_id === 'string' &&
  'began_at' in value &&
  typeof value.began_at === 'string' &&
  'touched_at' in value &&
  typeof value.touched_at === 'number'

const tripsIn = (text: string | null): Map<string, Trip> => {
  try {
    const all: unknown = JSON.parse(text ?? '{}')

    return new Map(Object.entries(all ?? {}).filter((one): one is [string, Trip] => isTrip(one[1])))
  } catch {
    return new Map()
  }
}

export const beginningAt = (now: number, items: readonly Item[]): string =>
  new Date(
    items
      .flatMap((item) => lastPutOff(item)?.at ?? [])
      .reduce((latest, at) => Math.max(latest, Date.parse(at) + 1), now),
  ).toISOString()

export const createTrips = (
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  now: () => number,
) => {
  const unsaved = new Map<string, string>()

  const get = (key: string): string | null => {
    try {
      return unsaved.get(key) ?? storage().getItem(key)
    } catch {
      return null
    }
  }
  const set = (key: string, value: string) => {
    try {
      storage().setItem(key, value)
      unsaved.delete(key)
    } catch {
      unsaved.set(key, value)
    }
  }
  const isOver = ({ touched_at }: Trip): boolean => Math.abs(now() - touched_at) >= UNTOUCHED
  const going = (): Map<string, Trip> => new Map([...tripsIn(get(TRIPS))].filter(([, trip]) => !isOver(trip)))
  const change = (list_id: string, trip: Trip | undefined) => {
    const others = [...going()].filter(([id]) => id !== list_id)
    set(
      TRIPS,
      JSON.stringify(Object.fromEntries([...others, ...(trip === undefined ? [] : [[list_id, trip]])])),
    )
  }
  const on = (list_id: string, person_id: string): Trip | undefined => {
    const trip = going().get(list_id)

    return trip?.person_id === person_id ? trip : undefined
  }

  return {
    on,
    begin: (list_id: string, person_id: string, began_at: string) =>
      change(list_id, { person_id, began_at, touched_at: now() }),
    touch: (list_id: string, person_id: string) => {
      const trip = on(list_id, person_id)
      if (trip !== undefined) change(list_id, { ...trip, touched_at: now() })
    },
    end: (list_id: string) => change(list_id, undefined),
    forget: () => {
      unsaved.delete(TRIPS)
      try {
        storage().removeItem(TRIPS)
      } catch {
        return
      }
    },
    left: ({ touched_at }: Trip): number => Math.max(touched_at + UNTOUCHED - now(), 0),
    isHinted: (): boolean => get(HINTED) !== null,
    hint: () => set(HINTED, '1'),
  }
}

export type Trips = ReturnType<typeof createTrips>

export const trips = createTrips(
  () => localStorage,
  () => Date.now(),
)
