import type { Deed } from '@grotti/shared'
import type { SQL } from 'drizzle-orm'

import { and, eq, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { NewChange } from './changes.ts'

import { list, member, thing } from '../db/schema.ts'
import { forgetLostLists, listsSeenBy } from './access.ts'
import { logChange } from './changes.ts'

export interface Doing {
  by: string | null
  at: string
}

const seenBy = (db: Database, account_id: string) => ({
  lists: listsSeenBy(db, account_id).map(({ list: { id } }) => id),
  households: db
    .select({ id: member.household_id })
    .from(member)
    .where(eq(member.account_id, account_id))
    .all()
    .map(({ id }) => id),
})

const missingIn = (some: readonly string[], others: readonly string[]) =>
  others.filter((id) => !some.includes(id))

export const logHousehold = (db: Database, household_id: string, { by, at }: Doing): number =>
  logChange(db, { at, made_at: at, by, kind: 'household', object_id: household_id, household_id })

export const logList = (db: Database, list_id: string, { by, at }: Doing): void => {
  const found = db.select().from(list).where(eq(list.id, list_id)).get()
  if (found === undefined) return
  const { household_id } = found
  const seq = logChange(db, { at, made_at: at, by, kind: 'list', object_id: list_id, list_id, household_id })
  db.update(list).set({ seq }).where(eq(list.id, list_id)).run()
}

const listsIn = (db: Database, household_id: string) =>
  db
    .select({ id: list.id })
    .from(list)
    .where(and(eq(list.household_id, household_id), isNull(list.deleted_at)))
    .all()

export const logPeopleIn = (db: Database, household_id: string, doing: Doing): void => {
  logHousehold(db, household_id, doing)
  for (const { id } of listsIn(db, household_id)) logList(db, id, doing)
}

export const logThings = (db: Database, which: SQL | undefined, did: Deed, { by, at }: Doing): void => {
  for (const { id, household_id } of db.select().from(thing).where(which).all()) {
    const seq = logChange(db, { at, made_at: at, by, kind: 'thing', object_id: id, household_id, did })
    db.update(thing).set({ seq }).where(eq(thing.id, id)).run()
  }
}

export const changingSight = <Result>(
  db: Database,
  account_ids: readonly string[],
  { by, at }: Doing,
  change: () => Result,
): Result => {
  const before = account_ids.map((account_id) => ({ account_id, ...seenBy(db, account_id) }))
  const result = change()
  forgetLostLists(db)

  for (const { account_id, lists, households } of before) {
    const after = seenBy(db, account_id)
    const tell = (kind: NewChange['kind'], object_id: string, about: 'list_id' | 'household_id') =>
      logChange(db, { at, made_at: at, by, kind, object_id, account_id, [about]: object_id })

    for (const id of missingIn(households, after.households)) tell('household_added', id, 'household_id')
    for (const id of missingIn(lists, after.lists)) tell('list_added', id, 'list_id')
    for (const id of missingIn(after.lists, lists)) tell('list_gone', id, 'list_id')
    for (const id of missingIn(after.households, households)) tell('household_gone', id, 'household_id')
  }

  return result
}
