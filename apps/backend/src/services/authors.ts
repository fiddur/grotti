import { sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'

import { author } from '../db/schema.ts'
import { newId } from '../tokens.ts'

export type Author = typeof author.$inferSelect

export const appKeyOf = ({ connection }: Viewer): string | null =>
  connection === null || connection.kind === 'phone' ? null : (connection.client_id ?? connection.id)

export const authorOf = (db: Database, viewer: Viewer): Author => {
  const app_key = appKeyOf(viewer)
  const { name } = viewer.account
  const through = app_key === null ? null : (viewer.connection?.name ?? null)

  return db
    .insert(author)
    .values({ id: newId(), kind: 'person', name, account_id: viewer.account.id, app_key, through })
    .onConflictDoUpdate({
      target: [
        sql`coalesce(${sql.identifier('account_id')}, ${sql.identifier('id')})`,
        sql`coalesce(${sql.identifier('app_key')}, '')`,
        sql`coalesce(${sql.identifier('outside_id')}, '')`,
      ],
      set: { name, through },
    })
    .returning()
    .get()
}
