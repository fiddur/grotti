import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'
import type { NeedSet } from './feeders.ts'
import type { Doing } from './sight.ts'

import { connection, needSet } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { appKeyOf } from './authors.ts'
import { connectionsOf, setsOn } from './feeders.ts'
import { changingFeeders } from './sight.ts'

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
  doing: Doing,
): string =>
  changingFeeders(db, doing, () => {
    const replaced_at = doing.at
    const { id } = db
      .insert(needSet)
      .values({ id: before?.id ?? newId(), list_id, ...app, replaced_at })
      .onConflictDoUpdate({ target: needSet.id, set: { ...app, replaced_at } })
      .returning({ id: needSet.id })
      .get()

    return id
  })
