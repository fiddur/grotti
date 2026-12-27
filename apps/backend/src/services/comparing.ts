import type { Compared, Comparison, Quantity, Thing } from '@grotti/shared'

import { addUp, compareRowsWithHome, nameKey } from '@grotti/shared'

import type { Database } from '../db/client.ts'

import { placesOf } from './households.ts'
import { readThings, thingNamed } from './things.ts'

export interface Row {
  id: string
  name: string
  note: string | null
  needed: Quantity | null
  grams_per_dl: number | null
}

const inside = /\(([^()]*)\)/g

const namesIn = ({ name, note }: Pick<Row, 'name' | 'note'>): string[] => {
  const texts = [name, note ?? '']
  const found = [
    ...texts,
    ...texts.map((text) => text.replaceAll(inside, ' ')),
    ...texts.flatMap((text) => [...text.matchAll(inside)].map(([, one = '']) => one)),
    ...(note ?? '').split(','),
  ]

  return [...new Set(found.map(nameKey))].filter((one) => one !== '')
}

const thingFor = (db: Database, household_id: string, row: Row): string | null => {
  for (const name of namesIn(row)) {
    const found = thingNamed(db, household_id, name)
    if (found !== null) return found
  }

  return null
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
  const matched = rows.map((row) => ({ row, thing_id: thingFor(db, household_id, row) }))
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
