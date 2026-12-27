import type { Household } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Doing } from './sight.ts'

import { place, stock, stockAdded, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { householdRun } from './access.ts'
import { getHousehold } from './households.ts'
import { logHousehold, logThings } from './sight.ts'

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
  for (const [position, id] of ids.entries()) {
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

const levels = ['out', 'not_counted', 'some', 'plenty'] as const

type Stock = typeof stock.$inferSelect

const addTo = (db: Database, there: Stock, more: Stock): void => {
  const level = levels[Math.max(levels.indexOf(there.level), levels.indexOf(more.level))]
  db.update(stock).set({ level }).where(eq(stock.id, there.id)).run()
  db.update(stockAdded).set({ stock_id: there.id }).where(eq(stockAdded.stock_id, more.id)).run()
  if (more.amount !== null && more.counted_by !== null && more.counted_at !== null) {
    db.insert(stockAdded)
      .values({
        id: newId(),
        stock_id: there.id,
        by: more.counted_by,
        at: more.counted_at,
        amount: more.amount,
        unit: more.unit,
      })
      .run()
  }
  db.delete(stock).where(eq(stock.id, more.id)).run()
}

const withoutPlace = (db: Database, thing_id: string): Stock | undefined =>
  db
    .select()
    .from(stock)
    .where(and(eq(stock.thing_id, thing_id), isNull(stock.place_id)))
    .get()

export const removePlace = (db: Database, viewer: Viewer, place_id: string, doing: Doing): Household => {
  const { household_id } = placeRun(db, viewer, place_id)
  const kept_there = db.select({ id: stock.thing_id }).from(stock).where(eq(stock.place_id, place_id))
  logThings(db, or(inArray(thing.id, kept_there), eq(thing.usual_place_id, place_id)), 'moved', doing)
  for (const held of db.select().from(stock).where(eq(stock.place_id, place_id)).all()) {
    const there = withoutPlace(db, held.thing_id)
    if (there === undefined) {
      db.update(stock).set({ place_id: null, spot: '' }).where(eq(stock.id, held.id)).run()
    } else {
      addTo(db, there, held)
    }
  }
  db.delete(place).where(eq(place.id, place_id)).run()
  putInOrder(
    db,
    placesIn(db, household_id).map(({ id }) => id),
  )
  logHousehold(db, household_id, doing)

  return getHousehold(db, viewer, household_id)
}
