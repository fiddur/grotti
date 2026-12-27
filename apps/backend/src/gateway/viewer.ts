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

  const { id } = found.connection

  return {
    account: found.account,
    rights: allowed(found.connection.rights, found.account.role).filter(
      (right) => right !== ONLY_FOR_OWN_APPS || found.connection.kind === 'phone',
    ),
    connection: {
      ...found.connection,
      lists: db
        .select()
        .from(connectionList)
        .where(eq(connectionList.connection_id, id))
        .all()
        .map(({ list_id }) => list_id),
      households: db
        .select()
        .from(connectionHousehold)
        .where(eq(connectionHousehold.connection_id, id))
        .all()
        .map(({ household_id }) => household_id),
    },
  }
}
