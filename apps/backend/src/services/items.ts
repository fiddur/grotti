import type { AtHomeForItem, Bought, Item, ItemPart, ListLang, Thing, Tick } from '@grotti/shared'

import { nameIn, nameKey, withTotals } from '@grotti/shared'
import { and, eq, inArray, isNull, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { FindAuthor } from './saved.ts'

import {
  bought,
  item,
  itemAlias,
  itemLabel,
  itemNextTime,
  itemPart,
  itemTick,
  list,
  needBought,
  notice,
} from '../db/schema.ts'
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
import { readThings } from './things.ts'

type PartRow = typeof itemPart.$inferSelect

const needOf = ({ need_set_id, need_key }: Pick<PartRow, 'need_set_id' | 'need_key'>): string =>
  JSON.stringify([need_set_id, need_key])

const boughtFor = (db: Database, parts: readonly PartRow[]) => {
  const sets = [...new Set(parts.flatMap(({ need_set_id }) => need_set_id ?? []))]
  const keys = [...new Set(parts.flatMap(({ need_key }) => need_key ?? []))]

  return db
    .select()
    .from(needBought)
    .where(and(inArray(needBought.need_set_id, sets), inArray(needBought.need_key, keys)))
    .orderBy(needBought.at, needBought.id)
    .all()
}

const asBought = ({ by, at, amount, unit }: typeof needBought.$inferSelect, find: FindAuthor): Bought => ({
  by: find(by),
  at,
  amount,
  unit,
})

const asPart = (row: PartRow, reader: string | null, find: FindAuthor): ItemPart => {
  const { id, seq, kind, by, at, amount, unit, label, url } = row
  const added_by = find(by)
  const isHidden = row.url_private && (reader === null || added_by.account_id !== reader)

  return { id, seq, kind, by: added_by, at, amount, unit, label, url: isHidden ? null : url }
}

const asTick = ({ seq, by, at }: typeof itemTick.$inferSelect, find: FindAuthor): Tick => ({
  seq,
  by: find(by),
  at,
})

type Named = Pick<Thing, 'name' | 'other_names' | 'lang_names' | 'former_names' | 'removed'>

export const nameOn = ({ lang }: { lang: ListLang }, name: string, thing: Named | null | undefined): string =>
  lang === 'as_written' || thing?.removed !== null ? name : nameIn(lang, thing, name)

export const nameOnList = (
  db: Database,
  on: { lang: ListLang },
  { name, thing_id }: Pick<Item, 'name' | 'thing_id'>,
): string => {
  if (on.lang === 'as_written' || thing_id === null) return name
  const [known] = readThings(db, [thing_id])

  return nameOn(on, name, known)
}

export const homeOf = (known: Thing | undefined): AtHomeForItem => ({
  stock: known?.removed === null ? known.stock : [],
  grams_per_dl: known?.grams_per_dl ?? null,
})

export const readItems = (db: Database, ids: readonly string[], reader: { id: string } | null): Item[] => {
  const wanted = [...ids]
  const found = db
    .select({ row: item, lang: list.lang })
    .from(item)
    .innerJoin(list, eq(list.id, item.list_id))
    .where(inArray(item.id, wanted))
    .orderBy(item.added_at, item.id)
    .all()
  if (found.length === 0) return []
  const rows = found.map(({ row }) => row)
  const parts = db
    .select()
    .from(itemPart)
    .where(inArray(itemPart.item_id, wanted))
    .orderBy(itemPart.at, itemPart.id)
    .all()
  const ticks = db
    .select()
    .from(itemTick)
    .where(inArray(itemTick.item_id, wanted))
    .orderBy(itemTick.at, itemTick.by)
    .all()
  const nextTimes = db
    .select()
    .from(itemNextTime)
    .where(inArray(itemNextTime.item_id, wanted))
    .orderBy(itemNextTime.at, itemNextTime.by)
    .all()
  const aliases = db
    .select()
    .from(itemAlias)
    .where(inArray(itemAlias.item_id, wanted))
    .orderBy(itemAlias.id)
    .all()
  const labels = db
    .select()
    .from(itemLabel)
    .where(inArray(itemLabel.item_id, wanted))
    .orderBy(itemLabel.label_id)
    .all()
  const boughtOnes = boughtFor(db, parts)
  const touches = touchesOn(db, 'item_id', wanted)
  const comments = commentsOn(db, 'item_id', wanted)
  const find = authorsById(db, [
    ...rows.map(({ added_by }) => added_by),
    ...[...parts, ...ticks, ...nextTimes, ...boughtOnes, ...touches, ...comments].map(({ by }) => by),
  ])
  const things = new Map(
    readThings(
      db,
      rows.flatMap(({ thing_id }) => thing_id ?? []),
    ).map((one) => [one.id, one]),
  )

  const partsOf = groupBy(parts, ({ item_id }) => item_id)
  const ticksOf = groupBy(ticks, ({ item_id }) => item_id)
  const nextTimesOf = groupBy(nextTimes, ({ item_id }) => item_id)
  const aliasesOf = groupBy(aliases, ({ item_id }) => item_id)
  const labelsOf = groupBy(labels, ({ item_id }) => item_id)
  const boughtOf = groupBy(boughtOnes, needOf)
  const touchesOf = groupBy(touches, ({ item_id }) => item_id)
  const commentsOf = groupBy(comments, ({ item_id }) => item_id)

  return found.map(({ row: { name_key: _, removed_at: __, ...row }, lang }) => {
    const mine = partsOf.get(row.id) ?? []
    const needs = [...new Set(mine.filter(({ kind }) => kind === 'need').map(needOf))]
    const known = row.thing_id === null ? undefined : things.get(row.thing_id)
    const name_here = nameOn({ lang }, row.name, known)

    return withTotals(
      {
        ...row,
        ...(name_here === row.name ? {} : { name_here }),
        label_ids: (labelsOf.get(row.id) ?? []).map(({ label_id }) => label_id),
        added_by: find(row.added_by),
        parts: mine.map((part) => asPart(part, reader?.id ?? null, find)),
        total: [],
        bought: needs.flatMap((need) => boughtOf.get(need) ?? []).map((one) => asBought(one, find)),
        to_buy: [],
        enough: false,
        ticks: (ticksOf.get(row.id) ?? []).map((one) => asTick(one, find)),
        next_time: (nextTimesOf.get(row.id) ?? []).map((one) => asTick(one, find)),
        comments: (commentsOf.get(row.id) ?? []).map((one) => asComment(one, find)),
        also_ids: (aliasesOf.get(row.id) ?? []).map(({ id }) => id),
        touches: (touchesOf.get(row.id) ?? []).map((one) => asTouch(one, find)),
      },
      homeOf(known),
    )
  })
}

export const boughtForNeedsOf = (db: Database, { parts }: Item): Bought[] => {
  const ids = parts.filter(({ kind }) => kind === 'need').map(({ id }) => id)
  const all = boughtFor(db, db.select().from(itemPart).where(inArray(itemPart.id, ids)).all())
  const find = authorsById(
    db,
    all.map(({ by }) => by),
  )

  return all.map((one) => asBought(one, find))
}

export const linkToThing = (db: Database, item_id: string, thing_id: string): void => {
  db.update(item).set({ thing_id }).where(eq(item.id, item_id)).run()
}

export const itemsOn = (db: Database, list_id: string, reader: { id: string } | null): Item[] =>
  readItems(
    db,
    db
      .select({ id: item.id })
      .from(item)
      .where(and(eq(item.list_id, list_id), isNull(item.removed_at)))
      .all()
      .map(({ id }) => id),
    reader,
  )

export const itemIdsNamed = (db: Database, list_id: string, item_id: string): string[] =>
  db
    .selectDistinct({ id: item.id })
    .from(item)
    .leftJoin(itemAlias, eq(itemAlias.item_id, item.id))
    .where(and(eq(item.list_id, list_id), or(eq(item.id, item_id), eq(itemAlias.id, item_id))))
    .all()
    .map(({ id }) => id)

export const itemIdsLike = (
  db: Database,
  list_id: string,
  { name, thing_id }: { name: string; thing_id: string | null },
): string[] =>
  db
    .select({ id: item.id })
    .from(item)
    .where(
      and(
        eq(item.list_id, list_id),
        or(eq(item.name_key, nameKey(name)), thing_id === null ? undefined : eq(item.thing_id, thing_id)),
      ),
    )
    .all()
    .map(({ id }) => id)

export type PartExtras = ReadonlyMap<
  string,
  Partial<Pick<PartRow, 'url_private' | 'need_set_id' | 'need_key'>>
>

const saveParts = (db: Database, item_id: string, parts: readonly ItemPart[], extras: PartExtras): void => {
  const kept = new Set(parts.map(({ id }) => id))
  const saved = db.select({ id: itemPart.id }).from(itemPart).where(eq(itemPart.item_id, item_id)).all()
  for (const { id } of saved) {
    if (!kept.has(id)) db.delete(itemPart).where(eq(itemPart.id, id)).run()
  }

  const known = new Set(saved.map(({ id }) => id))
  for (const { by, url, ...rest } of parts) {
    const row = { ...rest, by: by.id, ...extras.get(rest.id) }
    if (known.has(rest.id)) {
      const changed = url === null ? row : { ...row, url }
      db.update(itemPart).set(changed).where(eq(itemPart.id, rest.id)).run()
    } else {
      db.insert(itemPart)
        .values({ ...row, url, item_id })
        .run()
    }
  }
}

const saveTicks = (
  db: Database,
  table: typeof itemTick | typeof itemNextTime,
  item_id: string,
  ticks: readonly Tick[],
): void => {
  db.delete(table).where(eq(table.item_id, item_id)).run()
  for (const { by, at, seq } of ticks) db.insert(table).values({ item_id, by: by.id, at, seq }).run()
}

export const saveLabels = (db: Database, item_id: string, label_ids: readonly string[]): void => {
  db.delete(itemLabel).where(eq(itemLabel.item_id, item_id)).run()
  for (const label_id of label_ids) db.insert(itemLabel).values({ item_id, label_id }).run()
}

export const saveItem = (db: Database, saved: Item, extras: PartExtras = new Map()): void => {
  const { id, list_id, seq, name, thing_id, section_id, added_by, added_at, written } = saved
  const row = {
    seq,
    name,
    name_key: nameKey(name),
    thing_id,
    section_id,
    added_by: added_by.id,
    added_at,
    written,
    ...heldColumns(saved),
  }
  db.insert(item)
    .values({ id, list_id, ...row })
    .onConflictDoUpdate({ target: item.id, set: row })
    .run()

  saveParts(db, id, saved.parts, extras)
  saveTicks(db, itemTick, id, saved.ticks)
  saveTicks(db, itemNextTime, id, saved.next_time ?? [])
  saveLabels(db, id, saved.label_ids ?? [])
  for (const also_id of saved.also_ids) {
    db.insert(itemAlias).values({ id: also_id, item_id: id }).onConflictDoNothing().run()
  }
  saveTouches(db, { item_id: id }, saved.touches)
  saveComments(db, { item_id: id }, saved.comments)
}

export const moveItemInto = (db: Database, from: string, item_id: string): void => {
  db.update(itemPart).set({ item_id }).where(eq(itemPart.item_id, from)).run()
  db.update(needBought).set({ item_id }).where(eq(needBought.item_id, from)).run()
  db.update(bought).set({ item_id }).where(eq(bought.item_id, from)).run()
  db.update(notice).set({ item_id }).where(eq(notice.item_id, from)).run()
  db.delete(item).where(eq(item.id, from)).run()
}
