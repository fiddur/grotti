import type { Item, Right } from '@grotti/shared'
import type { SQL } from 'drizzle-orm'

import { hasRight } from '@grotti/shared'
import { and, eq, isNotNull, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'

import { connection as connected, connectionList, household, list, listGuest, member } from '../db/schema.ts'
import { refused } from '../refusal.ts'

export interface SeenList {
  list: typeof list.$inferSelect
  seen_as: 'maker' | 'member' | 'guest'
  can_manage: boolean
}

export interface SeenHousehold {
  household: typeof household.$inferSelect
  role: 'runs' | 'member'
}

const mine = alias(member, 'mine')

const makers = alias(member, 'makers')

const seenAs = (is_member: boolean, is_guest: boolean, is_maker: boolean): SeenList['seen_as'] | null => {
  if (is_maker) return 'maker'
  if (is_member) return 'member'

  return is_guest ? 'guest' : null
}

const isLeftBehind = ({ made_by, household_id }: SeenList['list']): boolean =>
  made_by === null && household_id === null

export interface Seeing {
  account: { id: string }
  connection: Viewer['connection']
}

const listsWhere = (db: Database, { account, connection }: Seeing, only?: SQL): SeenList[] =>
  db
    .select({ list, role: mine.role, guest: listGuest.account_id, maker: makers.account_id })
    .from(list)
    .leftJoin(mine, and(eq(mine.household_id, list.household_id), eq(mine.account_id, account.id)))
    .leftJoin(makers, and(eq(makers.household_id, list.household_id), eq(makers.account_id, list.made_by)))
    .leftJoin(listGuest, and(eq(listGuest.list_id, list.id), eq(listGuest.account_id, account.id)))
    .where(
      and(
        or(eq(list.made_by, account.id), isNotNull(mine.account_id), isNotNull(listGuest.account_id)),
        only,
      ),
    )
    .all()
    .flatMap(({ list: found, role, guest, maker }) => {
      const made = found.made_by === account.id && (found.household_id === null || role !== null)
      const seen_as = seenAs(role !== null, guest !== null, made)
      const picked = connection === null || connection.every_list || connection.lists.includes(found.id)
      if (seen_as === null || !picked) return []

      return [
        {
          list: found,
          seen_as,
          can_manage: made || (maker === null && (role === 'runs' || isLeftBehind(found))),
        },
      ]
    })

export const isOutsider = ({
  list: { household_id },
  seen_as,
}: Pick<SeenList, 'list' | 'seen_as'>): boolean => household_id !== null && seen_as === 'guest'

const isDeleted = ({ list: { deleted_at } }: SeenList): boolean => deleted_at !== null

export const listsSeen = (db: Database, viewer: Seeing): SeenList[] =>
  listsWhere(db, viewer).filter((found) => !isDeleted(found))

export const listsSeenBy = (db: Database, account_id: string, only?: string): SeenList[] =>
  listsWhere(
    db,
    { account: { id: account_id }, connection: null },
    only === undefined ? undefined : eq(list.id, only),
  ).filter((found) => !isDeleted(found))

export const forgetLostLists = (db: Database): void => {
  const picks = db
    .select({ list_id: connectionList.list_id, id: connected.id, account_id: connected.account_id })
    .from(connectionList)
    .innerJoin(connected, eq(connected.id, connectionList.connection_id))
    .all()

  for (const { id, account_id, list_id } of picks) {
    const [seen] = listsWhere(db, { account: { id: account_id }, connection: null }, eq(list.id, list_id))
    if (seen === undefined) {
      db.delete(connectionList)
        .where(and(eq(connectionList.connection_id, id), eq(connectionList.list_id, list_id)))
        .run()
    }
  }
}

export const deletedLists = (db: Database, viewer: Seeing): SeenList[] =>
  listsWhere(db, viewer).filter((found) => isDeleted(found) && found.can_manage)

export const listSeenOrDeleted = (db: Database, viewer: Viewer, list_id: string): SeenList => {
  const [found] = listsWhere(db, viewer, eq(list.id, list_id))
  if (found === undefined) throw refused('not_found')

  return found
}

export const listSeen = (db: Database, viewer: Viewer, list_id: string): SeenList => {
  const found = listSeenOrDeleted(db, viewer, list_id)
  if (isDeleted(found)) throw refused('deleted', 'The list has been deleted')

  return found
}

const managed = (found: SeenList): SeenList => {
  if (!found.can_manage) throw refused('not_allowed', 'Only for the one who made the list')

  return found
}

export const listManaged = (db: Database, viewer: Viewer, list_id: string): SeenList =>
  managed(listSeen(db, viewer, list_id))

export const listToRestore = (db: Database, viewer: Viewer, list_id: string): SeenList =>
  managed(listSeenOrDeleted(db, viewer, list_id))

const householdsWhere = (db: Database, { account, connection }: Seeing, only?: SQL): SeenHousehold[] =>
  db
    .select({ household, role: member.role })
    .from(member)
    .innerJoin(household, eq(household.id, member.household_id))
    .where(and(eq(member.account_id, account.id), only))
    .all()
    .filter(
      (found) =>
        connection === null ||
        connection.every_household ||
        connection.households.includes(found.household.id),
    )

export const householdsSeen = (db: Database, viewer: Seeing): SeenHousehold[] => householdsWhere(db, viewer)

export const householdSeen = (db: Database, viewer: Viewer, household_id: string): SeenHousehold => {
  const [found] = householdsWhere(db, viewer, eq(household.id, household_id))
  if (found === undefined) throw refused('not_found')

  return found
}

export const householdRun = (db: Database, viewer: Viewer, household_id: string): SeenHousehold => {
  const found = householdSeen(db, viewer, household_id)
  if (found.role !== 'runs') throw refused('not_allowed', 'Only for those who run the household')

  return found
}

export const mustRunHousehold = (db: Database, viewer: Viewer, household_id: string): void => {
  mustHave(viewer, 'households:write')
  const [found] = householdsWhere(db, viewer, eq(household.id, household_id))
  if (found?.role !== 'runs') throw refused('not_allowed', 'Only for those who run the household')
}

export const householdForLists = (db: Database, viewer: Viewer, household_id: string): string => {
  const { account, connection } = viewer
  const [found] = householdsWhere(db, { account, connection: null }, eq(household.id, household_id))
  const mayUse =
    connection === null ||
    connection.every_list ||
    connection.every_household ||
    connection.households.includes(household_id) ||
    listsSeen(db, viewer).some(({ list: { household_id: its } }) => its === household_id)
  if (found === undefined || !mayUse) throw refused('not_found')

  return household_id
}

export const itemFor = (
  { rights, connection }: Viewer,
  { seen_as, list: { household_id } }: SeenList,
  found: Item,
): Item => {
  const seesThings =
    seen_as !== 'guest' &&
    hasRight(rights, 'pantry:read') &&
    (connection === null ||
      connection.every_household ||
      (household_id !== null && connection.households.includes(household_id)))

  return seesThings ? found : { ...found, thing_id: null }
}

export const mustHave = ({ rights }: Viewer, right: Right): void => {
  if (!hasRight(rights, right)) throw refused('not_allowed', `Needs ${right}`)
}

export const pantrySeen = (
  db: Database,
  viewer: Viewer,
  household_id: string,
  right: 'pantry:read' | 'pantry:write',
): SeenHousehold => {
  mustHave(viewer, right)

  return householdSeen(db, viewer, household_id)
}
