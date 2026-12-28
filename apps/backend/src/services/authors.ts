import type { Author } from '@grotti/shared'

import { sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Viewer } from '../gateway/viewer.ts'

import { author } from '../db/schema.ts'
import { newId } from '../tokens.ts'

export type AuthorRow = typeof author.$inferSelect

export const appKeyOf = ({ connection }: Viewer): string | null =>
  connection === null || connection.kind === 'phone' ? null : (connection.client_id ?? connection.id)

export const asAuthor = ({ id, name, kind, account_id, through }: AuthorRow): Author => ({
  id,
  name,
  kind,
  account_id: kind === 'person' ? account_id : null,
  through,
})

const save = (db: Database, made: Omit<typeof author.$inferInsert, 'id'>): AuthorRow => {
  const { name, through } = made

  return db
    .insert(author)
    .values({ id: newId(), ...made })
    .onConflictDoUpdate({
      target: [
        author.kind,
        sql`coalesce(${sql.identifier('account_id')}, ${sql.identifier('id')})`,
        sql`coalesce(${sql.identifier('app_key')}, '')`,
        sql`coalesce(${sql.identifier('outside_id')}, '')`,
      ],
      set: { name, through },
    })
    .returning()
    .get()
}

const givenBy = (viewer: Viewer) => ({
  account_id: viewer.account.id,
  app_key: appKeyOf(viewer),
  through: appKeyOf(viewer) === null ? null : (viewer.connection?.name ?? null),
})

export const authorOf = (
  db: Database,
  { viewer, acting_for }: Pick<SignedInCall, 'viewer' | 'acting_for'>,
): AuthorRow =>
  save(
    db,
    acting_for === null
      ? { ...givenBy(viewer), kind: 'person', name: viewer.account.name }
      : { ...givenBy(viewer), kind: 'outside_person', name: acting_for.name, outside_id: acting_for.id },
  )

export const authorOfAccount = (db: Database, { id, name }: { id: string; name: string }): AuthorRow =>
  save(db, { kind: 'person', name, account_id: id, app_key: null, through: null })
