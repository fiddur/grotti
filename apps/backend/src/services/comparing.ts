import type { Compared, Comparison, Quantity, Thing } from '@grotti/shared'

import { addUp, compareRowsWithHome, nameKey } from '@grotti/shared'

import type { Database } from '../db/client.ts'

import { placesOf } from './households.ts'
import { readThings, thingsByName } from './things.ts'

export interface Row {
  id: string
  name: string
  note: string | null
  needed: Quantity | null
  grams_per_dl: number | null
}

const inside = /\(([^()]*)\)/g

const MOST_NAMES = 20

const withoutInside = (text: string): string => text.replaceAll(inside, ' ')

const insideOf = (text: string): string[] => [...text.matchAll(inside)].map(([, one = '']) => one)

const kindOf = (name: string): string | undefined => {
  const [main = ''] = withoutInside(name).split(',')

  return nameKey(main)
    .split(' ')
    .filter((word) => word !== '' && !/\d/.test(word))
    .at(-1)
}

const namesIn = ({ name, note }: Pick<Row, 'name' | 'note'>): string[] => {
  const kind = kindOf(name)
  const isKind = (one: string) => kind === undefined || one.includes(kind)
  const noted =
    note === null || kind === undefined
      ? []
      : [note, withoutInside(note), ...insideOf(note), ...note.split(',')].map(nameKey)
  const called = [
    ...[name, withoutInside(name)].map(nameKey),
    ...[...insideOf(name).map(nameKey), ...noted].filter(isKind),
  ]

  return [...new Set(called)].filter((one) => one !== '').slice(0, MOST_NAMES)
}

const NOTHING_AT_HOME = { stock: [], always_at_home: false }

const compareSame = (
  rows: readonly Row[],
  thing: Thing | undefined,
  places: ReadonlyMap<string, string>,
): [string, Compared][] => {
  const [first] = rows
  const grams_per_dl = thing?.grams_per_dl ?? first?.grams_per_dl ?? null
  const { stock, always_at_home } = thing ?? NOTHING_AT_HOME
  const states = compareRowsWithHome(
    rows.map(({ needed }) => needed),
    { stock, always_at_home, grams_per_dl },
  )
  const there = stock.filter(({ level }) => level !== 'out')
  const shown = {
    thing_id: thing?.id ?? null,
    at_home: addUp(
      there.flatMap(({ amounts }) => amounts),
      grams_per_dl,
    ),
    places: there.flatMap(({ place_id }) => places.get(place_id ?? '') ?? []),
  }

  return rows.flatMap(({ id, name, needed }, at) => {
    const state = states[at]

    return state === undefined ? [] : [[id, { id, name, needed, ...shown, ...state }]]
  })
}

export const compareRows = (db: Database, household_id: string, rows: readonly Row[]): Comparison => {
  const named = thingsByName(db, household_id)
  const matched = rows.map((row) => ({
    row,
    thing_id: namesIn(row).flatMap((name) => named.get(name) ?? [])[0] ?? null,
  }))
  const ids = [...new Set(matched.flatMap(({ thing_id }) => thing_id ?? []))]
  const things = new Map(readThings(db, ids).map((one) => [one.id, one]))
  const places = new Map(placesOf(db, household_id).map(({ id, name }) => [id, name]))
  const compared = new Map([
    ...matched
      .filter(({ thing_id }) => thing_id === null)
      .flatMap(({ row }) => compareSame([row], undefined, places)),
    ...ids.flatMap((id) =>
      compareSame(
        matched.filter(({ thing_id }) => thing_id === id).map(({ row }) => row),
        things.get(id),
        places,
      ),
    ),
  ])

  return { household_id, ingredients: rows.flatMap(({ id }) => compared.get(id) ?? []) }
}
