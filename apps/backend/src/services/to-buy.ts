import type { Item, Thing } from '@grotti/shared'

import { nameKey, namesBeside } from '@grotti/shared'
import { and, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Doing } from './sight.ts'

import { item, list, thing } from '../db/schema.ts'
import { logChange } from './changes.ts'
import { linkToThing, readItems } from './items.ts'
import { thingNamed } from './things.ts'

const onLists = (db: Database) =>
  db
    .select({
      id: item.id,
      name: item.name,
      list_id: item.list_id,
      household_id: list.household_id,
      is_shown: sql`${item.removed_at} is null and ${list.deleted_at} is null`.mapWith(Boolean),
    })
    .from(item)
    .innerJoin(list, eq(list.id, item.list_id))

const isLoose = (db: Database) =>
  or(
    isNull(item.thing_id),
    inArray(item.thing_id, db.select({ id: thing.id }).from(thing).where(isNotNull(thing.removed_at))),
  )

const itemsOf = (db: Database, thing_id: string) => onLists(db).where(eq(item.thing_id, thing_id)).all()

const itemsWithout = (db: Database, named: Thing) => {
  const { household_id, name } = named
  const isNamed = inArray(item.name_key, [name, ...namesBeside(named)].map(nameKey))

  return onLists(db)
    .where(and(eq(list.household_id, household_id), isNamed, isLoose(db)))
    .all()
}

type OnList = ReturnType<typeof itemsOf>[number]

const shownOf = ({ total, to_buy, enough, name_here }: Item): string =>
  JSON.stringify([total, to_buy, enough, name_here])

const allShownOf = (db: Database, items: readonly OnList[]): Map<string, string> =>
  items.length === 0
    ? new Map()
    : new Map(
        readItems(
          db,
          items.map(({ id }) => id),
          null,
        ).map((one) => [one.id, shownOf(one)]),
      )

const newThingsFor = (db: Database, saved: Thing, known: readonly OnList[]) =>
  saved.removed === null
    ? itemsWithout(db, saved).map((one) => ({ one, thing_id: saved.id }))
    : known.flatMap((one) => {
        const thing_id = thingNamed(db, saved.household_id, one.name)

        return thing_id === null ? [] : [{ one, thing_id }]
      })

export const changingToBuy = (
  db: Database,
  { at, by }: Doing,
  saved: Thing,
  save: () => void,
  joined_id: string | null = null,
): void => {
  const known = itemsOf(db, saved.id)
  const joining = joined_id === null ? [] : itemsOf(db, joined_id)
  const shown = known.filter(({ is_shown }) => is_shown)
  const before = allShownOf(db, shown)
  save()

  const moved = [...newThingsFor(db, saved, known), ...joining.map((one) => ({ one, thing_id: saved.id }))]
  for (const { one, thing_id } of moved) linkToThing(db, one.id, thing_id)
  const after = allShownOf(db, shown)
  const changed = new Map(
    [
      ...shown.filter(({ id }) => before.get(id) !== after.get(id)),
      ...moved.flatMap(({ one }) => (one.is_shown ? [one] : [])),
    ].map((one) => [one.id, one]),
  )

  for (const { id, list_id, household_id } of changed.values()) {
    const about = { kind: 'item' as const, object_id: id, list_id, household_id }
    const seq = logChange(db, { at, made_at: at, by, ...about })
    db.update(item).set({ seq }).where(eq(item.id, id)).run()
  }
}
