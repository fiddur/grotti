import { and, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'
import type { NeedSet } from './feeders.ts'
import type { Doing } from './sight.ts'

import { connection, itemPart, need, needBought, needSet } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { appKeyOf } from './authors.ts'
import { isFeeding, setsOn } from './feeders.ts'
import { isSameThing } from './placing.ts'
import { changingFeeders } from './sight.ts'
import { changingBought } from './to-buy.ts'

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

const leftBy = (db: Database, list_id: string, { app_key, app_name }: App): NeedSet[] =>
  setsOn(db, list_id).filter(
    (set) => set.app_key !== app_key && set.app_name === app_name && !isFeeding(db, set),
  )

export const setOf = (db: Database, list_id: string, app: App): NeedSet | undefined =>
  setsOn(db, list_id).find(({ app_key }) => app_key === app.app_key) ?? leftBy(db, list_id, app).at(0)

const takeOver = (db: Database, from: string, need_set_id: string): void => {
  const own = db.select().from(need).where(eq(need.need_set_id, need_set_id)).all()
  const known = new Map(own.map((row) => [row.key, row]))
  for (const row of db.select().from(need).where(eq(need.need_set_id, from)).all()) {
    const same = known.get(row.key)
    if (same === undefined) {
      db.update(need)
        .set({ need_set_id })
        .where(and(eq(need.need_set_id, from), eq(need.key, row.key)))
        .run()
    } else if (!isSameThing(row, same)) {
      db.delete(needBought)
        .where(and(eq(needBought.need_set_id, from), eq(needBought.need_key, row.key)))
        .run()
      db.update(itemPart)
        .set({ need_key: null })
        .where(and(eq(itemPart.need_set_id, from), eq(itemPart.need_key, row.key)))
        .run()
    }
  }
  db.update(needBought).set({ need_set_id }).where(eq(needBought.need_set_id, from)).run()
  db.update(itemPart).set({ need_set_id }).where(eq(itemPart.need_set_id, from)).run()
  db.delete(needSet).where(eq(needSet.id, from)).run()
}

export const saveSet = (
  db: Database,
  { id: list_id }: SeenList['list'],
  app: App,
  before: NeedSet | undefined,
  doing: Doing,
): { id: string; item_ids: string[] } =>
  changingFeeders(db, doing, () => {
    const replaced_at = doing.at
    const { id } = db
      .insert(needSet)
      .values({ id: before?.id ?? newId(), list_id, ...app, replaced_at })
      .onConflictDoUpdate({ target: needSet.id, set: { ...app, replaced_at } })
      .returning({ id: needSet.id })
      .get()
    const item_ids = leftBy(db, list_id, app).flatMap((left) =>
      changingBought(db, doing, [left.id, id], () => takeOver(db, left.id, id)),
    )

    return { id, item_ids }
  })
