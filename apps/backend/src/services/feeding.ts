import type { ListSummary } from '@grotti/shared'

import { hasRight } from '@grotti/shared'
import { asc, eq, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'
import type { Doing } from './sight.ts'

import { connection, needSet } from '../db/schema.ts'
import { withPicks } from '../gateway/viewer.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { listsSeen } from './access.ts'
import { appKeyOf } from './authors.ts'
import { logList } from './sight.ts'

export type NeedSet = typeof needSet.$inferSelect

const connectionsOf = (db: Database, app_key: string) =>
  db
    .select()
    .from(connection)
    .where(or(eq(connection.client_id, app_key), eq(connection.id, app_key)))
    .all()

const setsOn = (db: Database, list_id: string): NeedSet[] =>
  db
    .select()
    .from(needSet)
    .where(eq(needSet.list_id, list_id))
    .orderBy(asc(needSet.app_name), needSet.id)
    .all()

const isFeeding = (db: Database, { list_id, app_key }: NeedSet): boolean =>
  connectionsOf(db, app_key).some(
    (row) =>
      hasRight(row.rights, 'lists:write') &&
      listsSeen(db, { account: { id: row.account_id }, connection: withPicks(db, row) }).some(
        ({ list }) => list.id === list_id,
      ),
  )

export const feedersOf = (db: Database, list_id: string): ListSummary['fed_by'] =>
  setsOn(db, list_id)
    .filter((set) => isFeeding(db, set))
    .map(({ app_name, app_address, replaced_at }) => ({
      name: app_name,
      address: app_address,
      last_sent_at: replaced_at,
    }))

const addressOf = (db: Database, id: string): string | null => {
  const { address = null } =
    db.select({ address: connection.address }).from(connection).where(eq(connection.id, id)).get() ?? {}
  if (address === null) return null
  const site = address.includes('://') ? address : `https://${address}`

  return URL.canParse(site) ? new URL(site).origin : null
}

export const feedingApp = (db: Database, { viewer }: SignedInCall) => {
  const app_key = appKeyOf(viewer)
  if (app_key === null || viewer.connection === null) {
    throw refused('not_allowed', 'Only for a connected app. People add items instead')
  }

  return {
    app_key,
    app_name: viewer.connection.name,
    app_address: addressOf(db, viewer.connection.id),
  }
}

type App = ReturnType<typeof feedingApp>

export const setOf = (db: Database, list_id: string, { app_key, app_name }: App): NeedSet | undefined => {
  const sets = setsOn(db, list_id)

  return (
    sets.find((set) => set.app_key === app_key) ??
    sets.find((set) => set.app_name === app_name && connectionsOf(db, set.app_key).length === 0)
  )
}

export const saveSet = (
  db: Database,
  { id: list_id }: SeenList['list'],
  app: App,
  before: NeedSet | undefined,
  { by, at }: Doing,
): string => {
  const { id } = db
    .insert(needSet)
    .values({ id: before?.id ?? newId(), list_id, ...app, replaced_at: at })
    .onConflictDoUpdate({ target: needSet.id, set: { ...app, replaced_at: at } })
    .returning({ id: needSet.id })
    .get()
  if (before?.app_key !== app.app_key || before.app_name !== app.app_name) logList(db, list_id, { by, at })

  return id
}

export const tellWhoWasFed = (db: Database, app_key: string, doing: Doing): void => {
  if (connectionsOf(db, app_key).length > 0) return
  for (const { list_id } of db.select().from(needSet).where(eq(needSet.app_key, app_key)).all()) {
    logList(db, list_id, doing)
  }
}
