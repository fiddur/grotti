import type { Deed, Right } from '@grotti/shared'
import type { SQL } from 'drizzle-orm'

import { hasRight } from '@grotti/shared'
import { and, eq, inArray, isNull, ne } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Connection } from '../gateway/viewer.ts'

import { connection as connected, list, listGuest, member, notice, thing } from '../db/schema.ts'
import { withPicks } from '../gateway/viewer.ts'
import { forgetLostLists, householdsSeen, listsSeen } from './access.ts'
import { logChange } from './changes.ts'

export interface Doing {
  by: string | null
  at: string
}

interface Seer {
  account_id: string
  connection: (Connection & { rights: readonly Right[] }) | null
}

const seersIn = (db: Database, account_ids: readonly string[]): Seer[] => {
  const connections = db
    .select()
    .from(connected)
    .where(and(inArray(connected.account_id, [...account_ids]), ne(connected.kind, 'phone')))
    .all()

  return [
    ...account_ids.map((account_id) => ({ account_id, connection: null })),
    ...connections.map((row) => ({
      account_id: row.account_id,
      connection: { ...withPicks(db, row), rights: row.rights },
    })),
  ]
}

interface Sight {
  lists: string[]
  households: { id: string; has_pantry: boolean }[]
}

const NO_SIGHT: Sight = { lists: [], households: [] }

const seenBy = (db: Database, { account_id, connection }: Seer): Sight => {
  const seeing = { account: { id: account_id }, connection }
  const may = (right: Right) => connection === null || hasRight(connection.rights, right)
  const has_pantry = may('pantry:read')

  return {
    lists: may('lists:read') ? listsSeen(db, seeing).map(({ list: { id } }) => id) : [],
    households:
      has_pantry || may('households:write')
        ? householdsSeen(db, seeing).map(({ household: { id } }) => ({ id, has_pantry }))
        : [],
  }
}

export const logHousehold = (db: Database, household_id: string, { by, at }: Doing): number =>
  logChange(db, { at, made_at: at, by, kind: 'household', object_id: household_id, household_id })

export const logList = (db: Database, list_id: string, { by, at }: Doing): void => {
  const found = db.select().from(list).where(eq(list.id, list_id)).get()
  if (found === undefined) return
  const { household_id } = found
  const seq = logChange(db, { at, made_at: at, by, kind: 'list', object_id: list_id, list_id, household_id })
  db.update(list).set({ seq }).where(eq(list.id, list_id)).run()
}

const listsIn = (db: Database, household_ids: readonly string[]) =>
  db
    .select({ id: list.id })
    .from(list)
    .where(and(inArray(list.household_id, [...household_ids]), isNull(list.deleted_at)))
    .all()
    .map(({ id }) => id)

export const logPeopleIn = (db: Database, household_id: string, doing: Doing): void => {
  logHousehold(db, household_id, doing)
  for (const id of listsIn(db, [household_id])) logList(db, id, doing)
}

export const logThings = (db: Database, which: SQL | undefined, did: Deed, { by, at }: Doing): void => {
  for (const { id, household_id } of db.select().from(thing).where(which).all()) {
    const seq = logChange(db, { at, made_at: at, by, kind: 'thing', object_id: id, household_id, did })
    db.update(thing).set({ seq }).where(eq(thing.id, id)).run()
  }
}

const tellOf =
  (db: Database, { account_id, connection }: Seer, { by, at }: Doing) =>
  (kind: 'list_added' | 'list_gone' | 'household_added' | 'household_gone' | 'notice', id: string): void => {
    const about = kind === 'notice' ? {} : kind.startsWith('list') ? { list_id: id } : { household_id: id }
    const whose = { account_id, connection_id: connection?.id }
    logChange(db, { at, made_at: at, by, kind, object_id: id, ...whose, ...about })
  }

export const tellToReadAgain = (db: Database, household_id: string, doing: Doing): void => {
  const lists = new Set(listsIn(db, [household_id]))
  const guests = db
    .select({ id: listGuest.account_id })
    .from(listGuest)
    .where(inArray(listGuest.list_id, [...lists]))
    .all()
  const members = db
    .select({ id: member.account_id })
    .from(member)
    .where(eq(member.household_id, household_id))
    .all()
  const accounts = new Set([...members, ...guests].map(({ id }) => id))

  for (const seer of seersIn(db, [...accounts])) {
    const seen = seenBy(db, seer)
    const tell = tellOf(db, seer, doing)
    if (seen.households.some(({ id }) => id === household_id)) continue
    for (const id of seen.lists.filter((one) => lists.has(one))) tell('list_added', id)
  }
}

const noticesTo = (db: Database, account_ids: readonly string[]) =>
  db
    .select({
      id: notice.id,
      account_id: notice.account_id,
      list_id: notice.list_id,
      household_id: notice.household_id,
    })
    .from(notice)
    .where(inArray(notice.account_id, [...account_ids]))
    .all()

const keyOf = ({ account_id, connection }: Seer): string => `${account_id}/${connection?.id ?? ''}`

const differing = (before: Sight, after: Sight) => {
  const isIn = (some: Sight['households'], { id, has_pantry }: Sight['households'][number]) =>
    some.some((one) => one.id === id && one.has_pantry === has_pantry)

  return {
    households_added: after.households.filter((one) => !isIn(before.households, one)).map(({ id }) => id),
    lists_added: after.lists.filter((id) => !before.lists.includes(id)),
    lists_gone: before.lists.filter((id) => !after.lists.includes(id)),
    households_gone: before.households.filter((one) => !isIn(after.households, one)).map(({ id }) => id),
  }
}

const changingSightOf = <Result>(
  db: Database,
  doing: Doing,
  { account_ids, findSeers }: { account_ids: readonly string[]; findSeers: () => Seer[] },
  change: () => Result,
): Result => {
  const before = new Map(findSeers().map((seer) => [keyOf(seer), seenBy(db, seer)]))
  const notices = noticesTo(db, account_ids)
  const result = change()
  forgetLostLists(db)

  for (const seer of findSeers()) {
    const tell = tellOf(db, seer, doing)
    const now = seenBy(db, seer)
    const { households_added, lists_added, lists_gone, households_gone } = differing(
      before.get(keyOf(seer)) ?? NO_SIGHT,
      now,
    )
    for (const id of lists_gone) tell('list_gone', id)
    for (const id of households_gone) tell('household_gone', id)
    for (const id of households_added) tell('household_added', id)
    const looks_new = new Set(listsIn(db, [...households_gone, ...households_added]))
    const lists_to_read = now.lists.filter((id) => lists_added.includes(id) || looks_new.has(id))
    for (const id of lists_to_read) tell('list_added', id)

    const changed = new Set([...lists_gone, ...households_gone, ...households_added, ...lists_added])
    for (const { id, account_id, list_id, household_id } of notices) {
      if (account_id === seer.account_id && changed.has(list_id ?? household_id ?? '')) tell('notice', id)
    }
  }

  return result
}

export const changingSight = <Result>(
  db: Database,
  accounts: readonly string[],
  doing: Doing,
  change: () => Result,
): Result => {
  const account_ids = [...new Set(accounts)]

  return changingSightOf(db, doing, { account_ids, findSeers: () => seersIn(db, account_ids) }, change)
}

export const changingPicks = (
  db: Database,
  { account_id, connection_id }: { account_id: string; connection_id: string },
  doing: Doing,
  change: () => void,
): void => {
  const account_ids = [account_id]
  const findSeers = () =>
    seersIn(db, account_ids).filter(({ connection }) => connection?.id === connection_id)

  changingSightOf(db, doing, { account_ids, findSeers }, change)
}
