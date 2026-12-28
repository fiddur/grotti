import type { Pantry, Thing, ThingDetail } from '@grotti/shared'
import type { OutputOf, ReadInputOf } from '@grotti/shared/operations'

import { hasRight, nameKey, namesBeside } from '@grotti/shared'
import { and, eq, inArray, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'

import { item, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { listsSeen, pantrySeen } from './access.ts'
import { lastSeq } from './changes.ts'
import { placesOf, sectionsOf } from './households.ts'
import { readItems } from './items.ts'
import { readThings, thingIdOf } from './things.ts'

const thingsIn = (db: Database, household_id: string, { removed = false } = {}): Thing[] =>
  readThings(
    db,
    db
      .select({ id: thing.id })
      .from(thing)
      .where(and(eq(thing.household_id, household_id), removed ? undefined : isNull(thing.removed_at)))
      .all()
      .map(({ id }) => id),
  )

export const thingSeen = (
  db: Database,
  viewer: Viewer,
  thing_id: string,
  right: Parameters<typeof pantrySeen>[3],
): Thing => {
  const [found] = readThings(db, [thingIdOf(db, thing_id)])
  if (found === undefined) throw refused('not_found')
  pantrySeen(db, viewer, found.household_id, right)

  return found
}

export const getPantry = (db: Database, viewer: Viewer, household_id: string): Pantry => {
  pantrySeen(db, viewer, household_id, 'pantry:read')

  return {
    household_id,
    places: placesOf(db, household_id),
    sections: sectionsOf(db, household_id),
    things: thingsIn(db, household_id),
    seen: lastSeq(db),
  }
}

const NO_MATCH = 4

const matchOf = (wanted: string, texts: readonly string[]): number =>
  Math.min(
    NO_MATCH,
    ...texts.map(nameKey).map((text) => {
      if (text === wanted) return 0
      if (text.startsWith(wanted)) return 1
      if (text.includes(` ${wanted}`)) return 2

      return text.includes(wanted) ? 3 : NO_MATCH
    }),
  )

export const findThings = (
  db: Database,
  viewer: Viewer,
  { household_id, q, removed }: ReadInputOf<'find_things'>,
): OutputOf<'find_things'> => {
  pantrySeen(db, viewer, household_id, 'pantry:read')
  const wanted = nameKey(q)
  const places = new Map(placesOf(db, household_id).map(({ id, name, room }) => [id, [name, room]]))
  const whereabouts = ({ stock }: Thing) =>
    stock
      .filter(({ level }) => level !== 'out')
      .flatMap(({ place_id, spot }) => [spot, ...(places.get(place_id ?? '') ?? [])])

  const found = thingsIn(db, household_id, { removed }).map((one) => ({
    thing: one,
    by_name: matchOf(wanted, [one.name, ...namesBeside(one)]),
    by_place: matchOf(wanted, whereabouts(one)),
  }))

  return {
    things: found
      .filter(({ by_name, by_place }) => Math.min(by_name, by_place) < NO_MATCH)
      .toSorted((one, other) => one.by_name - other.by_name || one.by_place - other.by_place)
      .map((one) => one.thing),
  }
}

export const getThing = (db: Database, viewer: Viewer, thing_id: string): ThingDetail => {
  const found = thingSeen(db, viewer, thing_id, 'pantry:read')
  const lists = hasRight(viewer.rights, 'lists:read') ? listsSeen(db, viewer) : []
  const names = new Map(lists.map(({ list: { id, name } }) => [id, name]))
  const ids = db
    .select({ id: item.id })
    .from(item)
    .where(
      and(eq(item.thing_id, found.id), isNull(item.removed_at), inArray(item.list_id, [...names.keys()])),
    )
    .all()
    .map(({ id }) => id)

  return {
    thing: found,
    on_lists: readItems(db, ids, viewer.account).map(({ id, list_id, total }) => ({
      list_id,
      item_id: id,
      name: names.get(list_id) ?? '',
      total,
    })),
  }
}
