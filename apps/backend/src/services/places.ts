import type { Household } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { asc, eq, inArray, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Doing } from './sight.ts'

import { place, stock, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { householdRun } from './access.ts'
import { getHousehold } from './households.ts'
import { forgetPlaceInHalves, movedFrom } from './joined.ts'
import { logHousehold } from './sight.ts'
import { changeThing, madeNext } from './writes.ts'

const placesIn = (db: Database, household_id: string) =>
  db
    .select()
    .from(place)
    .where(eq(place.household_id, household_id))
    .orderBy(asc(place.position), asc(place.name))
    .all()

const placeRun = (db: Database, viewer: Viewer, place_id: string) => {
  const found = db.select().from(place).where(eq(place.id, place_id)).get()
  if (found === undefined) throw refused('not_found')
  householdRun(db, viewer, found.household_id)

  return found
}

const putInOrder = (db: Database, ids: readonly string[]): void => {
  const isAt = new Map(
    db
      .select({ id: place.id, position: place.position })
      .from(place)
      .where(inArray(place.id, [...ids]))
      .all()
      .map(({ id, position }) => [id, position]),
  )
  for (const [position, id] of [...ids.entries()].filter(([at, one]) => isAt.get(one) !== at)) {
    db.update(place).set({ position }).where(eq(place.id, id)).run()
  }
}

type PlaceRow = typeof place.$inferSelect

const roomByRoom = (places: readonly PlaceRow[]): string[] =>
  [...new Set(places.map(({ room }) => room))].flatMap((room) =>
    places.filter((one) => one.room === room).map(({ id }) => id),
  )

export const addPlace = (
  db: Database,
  viewer: Viewer,
  { household_id, name, room = '' }: ReadInputOf<'add_place'>,
  doing: Doing,
): Household => {
  householdRun(db, viewer, household_id)
  const position = (placesIn(db, household_id).at(-1)?.position ?? -1) + 1
  db.insert(place).values({ id: newId(), household_id, name, room, position }).run()
  putInOrder(db, roomByRoom(placesIn(db, household_id)))
  logHousehold(db, household_id, doing)

  return getHousehold(db, viewer, household_id)
}

export const updatePlace = (
  db: Database,
  viewer: Viewer,
  { place_id, name, room, position }: ReadInputOf<'update_place'>,
  doing: Doing,
): Household => {
  const before = placeRun(db, viewer, place_id)
  const { household_id } = before
  if (name !== undefined || room !== undefined) {
    db.update(place).set({ name, room }).where(eq(place.id, place_id)).run()
  }
  const changes_room = room !== undefined && room !== before.room
  if (position !== undefined || changes_room) {
    const places = placesIn(db, household_id)
    const others = places.filter(({ id }) => id !== place_id)
    const itself = places.filter(({ id }) => id === place_id)
    putInOrder(db, roomByRoom(others.toSpliced(position ?? others.length, 0, ...itself)))
  }
  logHousehold(db, household_id, doing)

  return getHousehold(db, viewer, household_id)
}

const thingsIn = (db: Database, place_id: string) =>
  db
    .select({ id: thing.id })
    .from(thing)
    .where(
      or(
        inArray(thing.id, db.select({ id: stock.thing_id }).from(stock).where(eq(stock.place_id, place_id))),
        eq(thing.usual_place_id, place_id),
      ),
    )
    .all()

export const removePlace = (db: Database, call: SignedInCall, place_id: string, doing: Doing): Household => {
  const { household_id } = placeRun(db, call.viewer, place_id)
  forgetPlaceInHalves(db, madeNext(db, call), place_id)
  for (const { id } of thingsIn(db, place_id)) {
    changeThing(db, call, id, { did: 'place_removed', place_id, added_id: movedFrom(place_id, id) })
  }
  db.delete(place).where(eq(place.id, place_id)).run()
  putInOrder(
    db,
    placesIn(db, household_id).map(({ id }) => id),
  )
  logHousehold(db, household_id, doing)

  return getHousehold(db, call.viewer, household_id)
}
