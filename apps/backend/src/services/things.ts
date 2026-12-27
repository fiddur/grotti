import type { Stock, Thing } from '@grotti/shared'

import { nameKey, withLevels } from '@grotti/shared'
import { eq, inArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { FindAuthor } from './saved.ts'

import { stock, stockAdded, thing, thingName } from '../db/schema.ts'
import { newId } from '../tokens.ts'
import {
  asComment,
  asTouch,
  authorsById,
  commentsOn,
  groupBy,
  heldColumns,
  saveComments,
  saveTouches,
  touchesOn,
} from './saved.ts'

type StockRow = typeof stock.$inferSelect
type AddedRow = typeof stockAdded.$inferSelect

const asStock = (row: StockRow, added: readonly AddedRow[], find: FindAuthor): Stock => ({
  place_id: row.place_id,
  level: row.level,
  amounts: [],
  counted_level: row.level,
  counted_amount: row.amount,
  counted_unit: row.unit,
  counted_by: row.counted_by === null ? null : find(row.counted_by),
  counted_at: row.counted_at,
  added: added.map(({ id, by, at, amount, unit }) => ({ id, by: find(by), at, amount, unit })),
  used_up: null,
  spot: row.spot,
  spot_at: row.spot_at,
})

export const readThings = (db: Database, ids: readonly string[]): Thing[] => {
  const wanted = [...ids]
  const rows = db
    .select()
    .from(thing)
    .where(inArray(thing.id, wanted))
    .orderBy(thing.name_key, thing.id)
    .all()
  const names = db
    .select()
    .from(thingName)
    .where(inArray(thingName.thing_id, wanted))
    .orderBy(thingName.position)
    .all()
  const stocks = db.select().from(stock).where(inArray(stock.thing_id, wanted)).orderBy(stock.place_id).all()
  const added = db
    .select()
    .from(stockAdded)
    .where(
      inArray(
        stockAdded.stock_id,
        stocks.map(({ id }) => id),
      ),
    )
    .orderBy(stockAdded.at, stockAdded.id)
    .all()
  const touches = touchesOn(db, 'thing_id', wanted)
  const comments = commentsOn(db, 'thing_id', wanted)
  const find = authorsById(db, [
    ...[...added, ...touches, ...comments].map(({ by }) => by),
    ...stocks.map(({ counted_by }) => counted_by),
  ])

  const namesOf = groupBy(names, ({ thing_id }) => thing_id)
  const stocksOf = groupBy(stocks, ({ thing_id }) => thing_id)
  const addedTo = groupBy(added, ({ stock_id }) => stock_id)
  const touchesOf = groupBy(touches, ({ thing_id }) => thing_id)
  const commentsOf = groupBy(comments, ({ thing_id }) => thing_id)

  return rows.map(({ name_key: _, removed_at: __, ...row }) =>
    withLevels({
      ...row,
      other_names: (namesOf.get(row.id) ?? []).map(({ name }) => name),
      stock: (stocksOf.get(row.id) ?? []).map((one) => asStock(one, addedTo.get(one.id) ?? [], find)),
      comments: (commentsOf.get(row.id) ?? []).map((one) => asComment(one, find)),
      touches: (touchesOf.get(row.id) ?? []).map((one) => asTouch(one, find)),
    }),
  )
}

const saveNames = (db: Database, { id, other_names }: Thing): void => {
  db.delete(thingName).where(eq(thingName.thing_id, id)).run()
  const names = new Map(other_names.map((name) => [nameKey(name), name]))
  for (const [position, [name_key, name]] of [...names].entries()) {
    db.insert(thingName).values({ thing_id: id, name, name_key, position }).run()
  }
}

const saveStock = (db: Database, thing_id: string, stocks: readonly Stock[]): void => {
  db.delete(stock).where(eq(stock.thing_id, thing_id)).run()
  for (const one of stocks) {
    const id = newId()
    db.insert(stock)
      .values({
        id,
        thing_id,
        place_id: one.place_id,
        level: one.counted_level,
        amount: one.counted_amount,
        unit: one.counted_unit,
        counted_by: one.counted_by?.id,
        counted_at: one.counted_at,
        spot: one.spot,
        spot_at: one.spot_at,
      })
      .run()
    for (const { by, ...added } of one.added) {
      db.insert(stockAdded)
        .values({ ...added, stock_id: id, by: by.id })
        .run()
    }
  }
}

export const saveThing = (db: Database, saved: Thing): void => {
  const { id, household_id, other_names: _, stock: stocks, comments, touches, ...rest } = saved
  const { seq, name, note, section_id, usual_place_id, skips_pantry, always_at_home, grams_per_dl } = rest
  const row = {
    seq,
    name,
    name_key: nameKey(name),
    note,
    section_id,
    usual_place_id,
    skips_pantry,
    always_at_home,
    grams_per_dl,
    written: rest.written,
    ...heldColumns(saved),
  }
  db.insert(thing)
    .values({ id, household_id, ...row })
    .onConflictDoUpdate({ target: thing.id, set: row })
    .run()

  saveNames(db, saved)
  saveStock(db, id, stocks)
  saveTouches(db, { thing_id: id }, touches)
  saveComments(db, { thing_id: id }, comments)
}
