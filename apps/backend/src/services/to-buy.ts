import type { Item, Thing } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { and, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Doing } from './sight.ts'

import { item, list, thing } from '../db/schema.ts'
import { logChange } from './changes.ts'
import { linkToThing, readItems } from './items.ts'

const onLists = (db: Database) =>
  db
    .select({ id: item.id, list_id: item.list_id, household_id: list.household_id })
    .from(item)
    .innerJoin(list, eq(list.id, item.list_id))

const isOnList = and(isNull(item.removed_at), isNull(list.deleted_at))

const itemsOf = (db: Database, thing_id: string) =>
  onLists(db)
    .where(and(eq(item.thing_id, thing_id), isOnList))
    .all()

const itemsWithout = (db: Database, { household_id, name, other_names }: Thing) => {
  const isLoose = or(
    isNull(item.thing_id),
    inArray(item.thing_id, db.select({ id: thing.id }).from(thing).where(isNotNull(thing.removed_at))),
  )
  const isNamed = inArray(item.name_key, [name, ...other_names].map(nameKey))

  return onLists(db)
    .where(and(eq(list.household_id, household_id), isNamed, isLoose, isOnList))
    .all()
}

type OnList = ReturnType<typeof itemsOf>[number]

const amountsOf = ({ total, to_buy, enough }: Item): string => JSON.stringify([total, to_buy, enough])

const amountsOn = (db: Database, items: readonly OnList[]): Map<string, string> =>
  items.length === 0
    ? new Map()
    : new Map(
        readItems(
          db,
          items.map(({ id }) => id),
          null,
        ).map((one) => [one.id, amountsOf(one)]),
      )

const namesOf = ({ name, other_names, removed }: Thing): string =>
  JSON.stringify(removed === null ? [name, ...other_names].map(nameKey) : null)

export const changingToBuy = (
  db: Database,
  { at, by }: Doing,
  earlier: Thing | undefined,
  saved: Thing,
  save: () => void,
): void => {
  const known = itemsOf(db, saved.id)
  const before = amountsOn(db, known)
  save()

  const isNewName = earlier === undefined || namesOf(earlier) !== namesOf(saved)
  const linked = saved.removed === null && isNewName ? itemsWithout(db, saved) : []
  for (const { id } of linked) {
    linkToThing(db, id, saved.id)
  }
  const after = amountsOn(db, known)
  const changed = known.filter(({ id }) => before.get(id) !== after.get(id))

  for (const { id, ...where } of [...changed, ...linked]) {
    const seq = logChange(db, { at, made_at: at, by, kind: 'item', object_id: id, ...where })
    db.update(item).set({ seq }).where(eq(item.id, id)).run()
  }
}
