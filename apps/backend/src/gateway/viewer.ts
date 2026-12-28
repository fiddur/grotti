import type { Right } from '@grotti/shared'

import { rights } from '@grotti/shared'
import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { account, connection, connectionHousehold, connectionList, session } from '../db/schema.ts'
import { digestOf } from '../tokens.ts'

export interface Connection {
  id: string
  kind: 'app' | 'assistant' | 'phone' | 'key'
  client_id: string | null
  name: string
  every_list: boolean
  every_household: boolean
  lists: readonly string[]
  households: readonly string[]
}

export interface Viewer {
  account: Omit<typeof account.$inferSelect, 'created_at' | 'last_here_at' | 'paused_at'>
  rights: readonly Right[]
  connection: Connection | null
  session?: string
}

const ONLY_FOR_APPS: Right = 'people:act'

const ONLY_FOR_ADMINS: Right = 'server:write'

const ONLY_FOR_OWN_APPS: Right = 'account:write'

const allowed = (given: readonly Right[], role: Viewer['account']['role']): Right[] =>
  given.filter((right) => role !== 'user' || right !== ONLY_FOR_ADMINS)

export const rightsOf = (
  { rights: given, kind }: { rights: readonly Right[]; kind: Connection['kind'] },
  role: Viewer['account']['role'],
): Right[] => allowed(given, role).filter((right) => right !== ONLY_FOR_OWN_APPS || kind === 'phone')

export const viewerBySession = (db: Database, token: string, now: Date): Viewer | null => {
  const found = db
    .select({ account, session })
    .from(session)
    .innerJoin(account, eq(account.id, session.account_id))
    .where(eq(session.token_hash, digestOf(token)))
    .get()
  if (found === undefined || found.account.paused_at !== null) return null
  if (found.session.expires_at <= now.toISOString()) return null

  return {
    account: found.account,
    rights: allowed(
      rights.filter((right) => right !== ONLY_FOR_APPS),
      found.account.role,
    ),
    connection: null,
    session: found.session.token_hash,
  }
}

export const withPicks = (db: Database, row: Omit<Connection, 'lists' | 'households'>): Connection => ({
  ...row,
  lists: db
    .select()
    .from(connectionList)
    .where(eq(connectionList.connection_id, row.id))
    .all()
    .map(({ list_id }) => list_id),
  households: db
    .select()
    .from(connectionHousehold)
    .where(eq(connectionHousehold.connection_id, row.id))
    .all()
    .map(({ household_id }) => household_id),
})

export const viewerByAccessToken = (db: Database, token: string, now: Date): Viewer | null => {
  const found = db
    .select({ account, connection })
    .from(connection)
    .innerJoin(account, eq(account.id, connection.account_id))
    .where(eq(connection.access_hash, digestOf(token)))
    .get()
  if (found === undefined || found.account.paused_at !== null) return null
  const ends = found.connection.access_expires_at
  if (ends !== null && ends <= now.toISOString()) return null

  return {
    account: found.account,
    rights: rightsOf(found.connection, found.account.role),
    connection: withPicks(db, found.connection),
  }
}

const USE_IS_NOTED_EVERY = 5 * 60 * 1000

export const noteUse = (db: Database, id: string, now: Date, version: string | null): void => {
  const found = db.select().from(connection).where(eq(connection.id, id)).get()
  if (found === undefined) return

  const app_version = version ?? found.app_version
  const is_fresh = now.getTime() - Date.parse(found.last_used_at ?? '') < USE_IS_NOTED_EVERY
  if (is_fresh && found.renewal_used && app_version === found.app_version) return

  db.update(connection)
    .set({ last_used_at: now.toISOString(), renewal_used: true, app_version })
    .where(eq(connection.id, id))
    .run()
}
