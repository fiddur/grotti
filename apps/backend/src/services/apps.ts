import type { AppOptions, ConnectedApp, InputOf, Reach, Right } from '@grotti/shared'

import { appRights, everyRightIn, usesHouseholds, usesLists } from '@grotti/shared'
import { and, asc, eq, isNotNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Doing } from './sight.ts'

import { connection, connectionHousehold, connectionList } from '../db/schema.ts'
import { originOf } from '../gateway/address.ts'
import { rightsOf } from '../gateway/viewer.ts'
import { refused } from '../refusal.ts'
import { mintToken, newId } from '../tokens.ts'
import { householdsSeen, listsSeen } from './access.ts'
import { tellWhoWasFed } from './feeding.ts'
import { settingsOf } from './settings.ts'
import { changingPicks } from './sight.ts'

type Row = typeof connection.$inferSelect

const householdChoices = (db: Database, viewer: Viewer) =>
  householdsSeen(db, viewer).map(({ household: { id, name } }) => ({ id, name }))

const listChoices = (db: Database, viewer: Viewer) => {
  const households = householdChoices(db, viewer)

  return listsSeen(db, viewer).map(({ list: { id, name, household_id } }) => ({
    id,
    name,
    household_name: households.find((household) => household.id === household_id)?.name ?? null,
  }))
}

const mayGive = ({ rights }: Viewer): Right[] =>
  appRights.filter((right) => right !== 'server:write' || rights.includes(right))

export const appOptions = (db: Database, viewer: Viewer): AppOptions => {
  const { address, mcp_on, keys_on } = settingsOf(db)

  return {
    rights: mayGive(viewer),
    lists: listChoices(db, viewer),
    households: householdChoices(db, viewer),
    address: address === null ? null : originOf(address),
    mcp_on,
    keys_on,
  }
}

export const picksOf = (db: Database, id: string) => ({
  list_ids: db
    .select()
    .from(connectionList)
    .where(eq(connectionList.connection_id, id))
    .all()
    .map(({ list_id }) => list_id),
  household_ids: db
    .select()
    .from(connectionHousehold)
    .where(eq(connectionHousehold.connection_id, id))
    .all()
    .map(({ household_id }) => household_id),
})

const described = (db: Database, viewer: Viewer, row: Row): ConnectedApp => {
  const { list_ids, household_ids } = picksOf(db, row.id)
  const named = (choices: readonly { id: string; name: string }[], ids: readonly string[]) =>
    choices.filter(({ id }) => ids.includes(id)).map(({ id, name }) => ({ id, name }))

  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    address: row.address,
    rights: rightsOf(row, viewer.account.role),
    every_list: row.every_list,
    every_household: row.every_household,
    lists: named(listChoices(db, viewer), list_ids),
    households: named(householdChoices(db, viewer), household_ids),
    app_version: row.app_version,
    connected_at: row.created_at,
    last_used_at: row.last_used_at,
  }
}

const mine = (viewer: Viewer) =>
  and(eq(connection.account_id, viewer.account.id), isNotNull(connection.access_hash))

export const connectedApps = (db: Database, viewer: Viewer): ConnectedApp[] =>
  db
    .select()
    .from(connection)
    .where(mine(viewer))
    .orderBy(asc(connection.created_at))
    .all()
    .map((row) => described(db, viewer, row))

const connectedApp = (db: Database, viewer: Viewer, id: string): Row => {
  const found = db
    .select()
    .from(connection)
    .where(and(mine(viewer), eq(connection.id, id)))
    .get()
  if (found === undefined) throw refused('not_found')

  return found
}

const everyKnown = (ids: readonly string[], choices: readonly { id: string }[]): void => {
  if (!ids.every((id) => choices.some((choice) => choice.id === id))) throw refused('not_found')
}

export const mustBeGivable = (
  db: Database,
  viewer: Viewer,
  { rights = [], list_ids = [], household_ids = [] }: Partial<Reach>,
): void => {
  const givable = mayGive(viewer)
  if (!rights.every((right) => givable.includes(right))) {
    throw refused('not_allowed', 'You cannot give all of these rights')
  }
  everyKnown(
    list_ids,
    listsSeen(db, viewer).map(({ list }) => list),
  )
  everyKnown(
    household_ids,
    householdsSeen(db, viewer).map(({ household }) => household),
  )
}

const withoutUnused = ({ rights, ...reach }: Reach): Reach => {
  const every_list = usesLists(rights) && reach.every_list
  const every_household = usesHouseholds(rights) && reach.every_household

  return {
    rights: everyRightIn(rights),
    every_list,
    list_ids: every_list || !usesLists(rights) ? [] : [...new Set(reach.list_ids)],
    every_household,
    household_ids: every_household || !usesHouseholds(rights) ? [] : [...new Set(reach.household_ids)],
  }
}

export const savePicks = (db: Database, viewer: Viewer, connection_id: string, reach: Reach): void => {
  const { rights, every_list, list_ids, every_household, household_ids } = withoutUnused(reach)
  db.update(connection)
    .set({ rights, every_list, every_household })
    .where(eq(connection.id, connection_id))
    .run()
  db.delete(connectionList).where(eq(connectionList.connection_id, connection_id)).run()
  db.delete(connectionHousehold).where(eq(connectionHousehold.connection_id, connection_id)).run()
  for (const list_id of list_ids) db.insert(connectionList).values({ connection_id, list_id }).run()
  for (const household_id of household_ids) {
    db.insert(connectionHousehold)
      .values({ connection_id, household_id, account_id: viewer.account.id })
      .run()
  }
}

type GivenReach = Omit<InputOf<'update_connected_app'>, 'app_id'>

const every = (what: 'every_list' | 'every_household', given: boolean | undefined, ids: unknown): boolean => {
  if (given === true && ids !== undefined) {
    throw refused('bad_request', `Either ${what} or the ids, not both`)
  }

  return given ?? false
}

const reachAfter = (given: GivenReach, before: Reach): Reach => {
  const { rights, every_list, list_ids, every_household, household_ids } = given

  return {
    rights: rights ?? before.rights,
    every_list:
      every_list === undefined && list_ids === undefined
        ? before.every_list
        : every('every_list', every_list, list_ids),
    list_ids: list_ids ?? before.list_ids,
    every_household:
      every_household === undefined && household_ids === undefined
        ? before.every_household
        : every('every_household', every_household, household_ids),
    household_ids: household_ids ?? before.household_ids,
  }
}

export const updateConnectedApp = (
  db: Database,
  viewer: Viewer,
  { app_id, ...given }: InputOf<'update_connected_app'>,
  doing: Doing,
): ConnectedApp => {
  const found = connectedApp(db, viewer, app_id)
  if (found.kind === 'phone') throw refused('not_allowed', 'Grotti’s own app can do all that you can')
  mustBeGivable(db, viewer, given)

  const { every_list, every_household } = found
  const rights = rightsOf(found, viewer.account.role)
  const before = { rights, every_list, every_household, ...picksOf(db, app_id) }
  changingPicks(db, { account_id: viewer.account.id, connection_id: app_id }, doing, () =>
    savePicks(db, viewer, app_id, reachAfter(given, before)),
  )

  return described(db, viewer, connectedApp(db, viewer, app_id))
}

const NOTHING: Reach = {
  rights: [],
  every_list: false,
  list_ids: [],
  every_household: false,
  household_ids: [],
}

export const createApiKey = (
  db: Database,
  viewer: Viewer,
  { name, ...given }: InputOf<'create_api_key'>,
  now: Date,
): { app: ConnectedApp; key: string } => {
  if (!settingsOf(db).keys_on) throw refused('not_allowed', 'API keys are switched off on this server')
  mustBeGivable(db, viewer, given)

  const { token, token_hash } = mintToken('grotti_key_')
  const id = newId()
  db.insert(connection)
    .values({
      id,
      account_id: viewer.account.id,
      kind: 'key',
      name,
      rights: [],
      access_hash: token_hash,
      created_at: now.toISOString(),
    })
    .run()
  savePicks(db, viewer, id, reachAfter(given, NOTHING))

  return { app: described(db, viewer, connectedApp(db, viewer, id)), key: token }
}

export const disconnectApp = (db: Database, viewer: Viewer, id: string, doing: Doing): void => {
  const { client_id } = connectedApp(db, viewer, id)
  db.delete(connection).where(eq(connection.id, id)).run()
  tellWhoWasFed(db, client_id ?? id, doing)
}
