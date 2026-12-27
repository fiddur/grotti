import type { Deed } from '@grotti/shared'
import type { SQL } from 'drizzle-orm'

import { and, eq, inArray, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Connection } from '../gateway/viewer.ts'
import type { Seeing } from './access.ts'
import type { NewChange } from './changes.ts'

import { connection as connected, list, listGuest, thing } from '../db/schema.ts'
import { withPicks } from '../gateway/viewer.ts'
import { forgetLostLists, householdsSeen, listsSeen } from './access.ts'
import { logChange } from './changes.ts'

export interface Doing {
  by: string | null
  at: string
}

type Seer = Seeing & { connection: Connection | null }

const seersIn = (db: Database, account_ids: readonly string[]): Seer[] => {
  const connections = db
    .select()
    .from(connected)
    .where(inArray(connected.account_id, [...account_ids]))
    .all()
    .filter(({ kind, every_list, every_household }) => kind !== 'phone' && !(every_list && every_household))

  return [
    ...account_ids.map((id) => ({ account: { id }, connection: null })),
    ...connections.map((row) => ({ account: { id: row.account_id }, connection: withPicks(db, row) })),
  ]
}

const seenBy = (db: Database, seer: Seer) => ({
  lists: seer.connection?.every_list ? [] : listsSeen(db, seer).map(({ list: { id } }) => id),
  households: seer.connection?.every_household
    ? []
    : householdsSeen(db, seer).map(({ household: { id } }) => id),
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

export const askGuestsToReadAgain = (db: Database, household_id: string, { by, at }: Doing): void => {
  const guests = db
    .select({ list_id: listGuest.list_id, account_id: listGuest.account_id })
    .from(listGuest)
    .innerJoin(list, eq(list.id, listGuest.list_id))
    .where(and(eq(list.household_id, household_id), isNull(list.deleted_at)))
    .all()
  for (const { list_id, account_id } of guests) {
    const about = { object_id: list_id, list_id, account_id }
    logChange(db, { at, made_at: at, by, kind: 'list_added', ...about })
  }
}

export const logThings = (db: Database, which: SQL | undefined, did: Deed, { by, at }: Doing): void => {
  for (const { id, household_id } of db.select().from(thing).where(which).all()) {
    const seq = logChange(db, { at, made_at: at, by, kind: 'thing', object_id: id, household_id, did })
    db.update(thing).set({ seq }).where(eq(thing.id, id)).run()
  }
}

const keyOf = ({ account, connection }: Seer): string => `${account.id}/${connection?.id ?? ''}`

const changingSightOf = <Result>(
  db: Database,
  { by, at }: Doing,
  findSeers: () => Seer[],
  change: () => Result,
): Result => {
  const before = findSeers().map((seer) => ({ key: keyOf(seer), ...seenBy(db, seer) }))
  const result = change()
  forgetLostLists(db)

  for (const seer of findSeers()) {
    const { lists, households } = before.find(({ key }) => key === keyOf(seer)) ?? {
      lists: [],
      households: [],
    }
    const after = seenBy(db, seer)
    const whose = { account_id: seer.account.id, connection_id: seer.connection?.id }
    const tell = (kind: NewChange['kind'], object_id: string, about: 'list_id' | 'household_id') =>
      logChange(db, { at, made_at: at, by, kind, object_id, ...whose, [about]: object_id })

    for (const id of missingIn(households, after.households)) tell('household_added', id, 'household_id')
    for (const id of missingIn(lists, after.lists)) tell('list_added', id, 'list_id')
    for (const id of missingIn(after.lists, lists)) tell('list_gone', id, 'list_id')
    for (const id of missingIn(after.households, households)) tell('household_gone', id, 'household_id')
  }

  return result
}

export const changingSight = <Result>(
  db: Database,
  account_ids: readonly string[],
  doing: Doing,
  change: () => Result,
): Result => changingSightOf(db, doing, () => seersIn(db, [...new Set(account_ids)]), change)

export const changingPicks = (
  db: Database,
  { account_id, connection_id }: { account_id: string; connection_id: string },
  doing: Doing,
  change: () => void,
): void =>
  changingSightOf(
    db,
    doing,
    () => seersIn(db, [account_id]).filter(({ connection }) => connection?.id === connection_id),
    change,
  )
