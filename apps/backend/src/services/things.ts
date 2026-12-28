import type { Stock, Thing } from '@grotti/shared'

import { isSameName, nameKey, namesBeside, withLevels } from '@grotti/shared'
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { FindAuthor } from './saved.ts'

import { bought, notice, stock, stockAdded, thing, thingAlias, thingName } from '../db/schema.ts'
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
  if (rows.length === 0) return []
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
        db.select({ id: stock.id }).from(stock).where(inArray(stock.thing_id, wanted)),
      ),
    )
    .orderBy(stockAdded.at, stockAdded.id)
    .all()
  const aliases = db
    .select()
    .from(thingAlias)
    .where(inArray(thingAlias.thing_id, wanted))
    .orderBy(thingAlias.id)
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
  const aliasesOf = groupBy(aliases, ({ thing_id }) => thing_id)
  const touchesOf = groupBy(touches, ({ thing_id }) => thing_id)
  const commentsOf = groupBy(comments, ({ thing_id }) => thing_id)

  return rows.map(({ name_key: _, removed_at: __, ...row }) =>
    withLevels({
      ...row,
      other_names: (namesOf.get(row.id) ?? []).flatMap(({ name, is_only_in_lang }) =>
        is_only_in_lang ? [] : [name],
      ),
      stock: (stocksOf.get(row.id) ?? []).map((one) => asStock(one, addedTo.get(one.id) ?? [], find)),
      comments: (commentsOf.get(row.id) ?? []).map((one) => asComment(one, find)),
      also_ids: (aliasesOf.get(row.id) ?? []).map(({ id }) => id),
      touches: (touchesOf.get(row.id) ?? []).map((one) => asTouch(one, find)),
    }),
  )
}

export const thingIdOf = (db: Database, id: string): string =>
  db.select().from(thingAlias).where(eq(thingAlias.id, id)).get()?.thing_id ?? id

const isNamed = (db: Database, name: string, others: readonly string[] = []) => {
  const key = nameKey(name)
  const alsoCalled = db.select({ id: thingName.thing_id }).from(thingName).where(eq(thingName.name_key, key))

  return or(inArray(thing.name_key, [name, ...others].map(nameKey)), inArray(thing.id, alsoCalled))
}

export const thingIdsLike = (
  db: Database,
  household_id: string,
  { id, name, other_names }: Pick<Thing, 'id' | 'name'> & Partial<Pick<Thing, 'other_names'>>,
): string[] =>
  db
    .select({ id: thing.id })
    .from(thing)
    .where(
      and(
        eq(thing.household_id, household_id),
        or(eq(thing.id, thingIdOf(db, id)), isNamed(db, name, other_names)),
      ),
    )
    .all()
    .map((found) => found.id)

export const thingNamed = (db: Database, household_id: string, name: string): string | null => {
  const found = db
    .select({ id: thing.id, name_key: thing.name_key })
    .from(thing)
    .where(and(eq(thing.household_id, household_id), isNull(thing.removed_at), isNamed(db, name)))
    .orderBy(thing.id)
    .all()

  return (found.find(({ name_key }) => name_key === nameKey(name)) ?? found.at(0))?.id ?? null
}

export const thingsByName = (db: Database, household_id: string): ReadonlyMap<string, string> => {
  const isThere = and(eq(thing.household_id, household_id), isNull(thing.removed_at))
  const others = db
    .select({ id: thing.id, name_key: thingName.name_key })
    .from(thingName)
    .innerJoin(thing, eq(thing.id, thingName.thing_id))
    .where(isThere)
    .orderBy(desc(thing.id))
    .all()
  const own = db
    .select({ id: thing.id, name_key: thing.name_key })
    .from(thing)
    .where(isThere)
    .orderBy(desc(thing.id))
    .all()

  return new Map([...others, ...own].map(({ id, name_key }) => [name_key, id]))
}

export const sectionOfThing = (db: Database, household_id: string, id: string): string | null =>
  db
    .select({ section_id: thing.section_id })
    .from(thing)
    .where(and(eq(thing.id, thingIdOf(db, id)), eq(thing.household_id, household_id)))
    .get()?.section_id ?? null

const saveNames = (db: Database, named: Thing): void => {
  const { id: thing_id, other_names } = named
  db.delete(thingName).where(eq(thingName.thing_id, thing_id)).run()
  for (const [position, name] of namesBeside(named).entries()) {
    const is_only_in_lang = !other_names.some((other) => isSameName(other, name))
    db.insert(thingName)
      .values({ thing_id, name, name_key: nameKey(name), position, is_only_in_lang })
      .run()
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
  const { lang_names = [], former_names = [] } = rest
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
    lang_names,
    former_names,
    written: rest.written,
    ...heldColumns(saved),
  }
  db.insert(thing)
    .values({ id, household_id, ...row })
    .onConflictDoUpdate({ target: thing.id, set: row })
    .run()

  saveNames(db, saved)
  for (const also_id of saved.also_ids) {
    db.insert(thingAlias).values({ id: also_id, thing_id: id }).onConflictDoNothing().run()
  }
  saveStock(db, id, stocks)
  saveTouches(db, { thing_id: id }, touches)
  saveComments(db, { thing_id: id }, comments)
}

export const moveThingInto = (db: Database, from: string, thing_id: string): void => {
  db.update(bought).set({ thing_id }).where(eq(bought.thing_id, from)).run()
  db.update(notice).set({ thing_id }).where(eq(notice.thing_id, from)).run()
  db.delete(thing).where(eq(thing.id, from)).run()
}
