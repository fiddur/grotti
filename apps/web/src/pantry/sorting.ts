import type { Thing } from '@grotti/shared'

import { compareSpots } from '@grotti/shared'

import type { ShownPantry } from '../copy/shown.ts'

import { stockHere } from './words.ts'

export type Sorting = 'name' | 'where'

export const roomsOf = ({ places }: Pick<ShownPantry, 'places'>): string[] => [
  ...new Set(places.map(({ room }) => room)),
]

const idsIn = ({ places }: ShownPantry, room: string | undefined): (string | null)[] =>
  room === undefined
    ? [...places.map(({ id }) => id), null]
    : places.filter((place) => place.room === room).map(({ id }) => id)

export const isInRoom = (thing: Thing, pantry: ShownPantry, room: string): boolean => {
  const ids = idsIn(pantry, room)

  return stockHere(thing, pantry).some(({ place_id }) => ids.includes(place_id))
}

export const byWhere = (things: readonly Thing[], pantry: ShownPantry, room: string | undefined): Thing[] => {
  const ids = idsIn(pantry, room)
  const placed = things.map((thing) => {
    const first = stockHere(thing, pantry).find(({ place_id }) => ids.includes(place_id))

    return {
      thing,
      at: first === undefined ? ids.length : ids.indexOf(first.place_id),
      spot: first?.spot ?? '',
    }
  })

  return placed
    .toSorted((one, other) => one.at - other.at || compareSpots(one.spot, other.spot))
    .map(({ thing }) => thing)
}
