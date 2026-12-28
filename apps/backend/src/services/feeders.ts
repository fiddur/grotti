import type { ListSummary } from '@grotti/shared'

import { hasRight } from '@grotti/shared'
import { and, eq, isNotNull, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { connection, needSet } from '../db/schema.ts'
import { withPicks } from '../gateway/viewer.ts'
import { isOutsider, listsSeen } from './access.ts'

export type NeedSet = typeof needSet.$inferSelect

export const connectionsOf = (db: Database, app_key: string) =>
  db
    .select()
    .from(connection)
    .where(
      and(
        isNotNull(connection.access_hash),
        or(eq(connection.client_id, app_key), eq(connection.id, app_key)),
      ),
    )
    .all()

export const setsOn = (db: Database, list_id: string): NeedSet[] =>
  db.select().from(needSet).where(eq(needSet.list_id, list_id)).orderBy(needSet.id).all()

export const isFeeding = (db: Database, { list_id, app_key }: NeedSet): boolean =>
  connectionsOf(db, app_key).some(
    (row) =>
      hasRight(row.rights, 'lists:write') &&
      listsSeen(db, { account: { id: row.account_id }, connection: withPicks(db, row) }).some(
        (found) => found.list.id === list_id && !isOutsider(found),
      ),
  )

export const feedersOf = (db: Database, list_id: string): ListSummary['fed_by'] => {
  const all = setsOn(db, list_id)
    .filter((set) => isFeeding(db, set))
    .toSorted((one, other) => other.replaced_at.localeCompare(one.replaced_at))
    .map(({ app_name: name, app_address: address, replaced_at: last_sent_at }) => {
      return { name, address, last_sent_at }
    })

  return all
    .filter(
      ({ name, address }, at) =>
        all.findIndex((other) => other.name === name && other.address === address) === at,
    )
    .toSorted((one, other) => one.name.localeCompare(other.name))
}

export const feedersNow = (db: Database): ReadonlyMap<string, string> =>
  new Map(
    db
      .selectDistinct({ list_id: needSet.list_id })
      .from(needSet)
      .all()
      .map(({ list_id }) => [
        list_id,
        JSON.stringify(feedersOf(db, list_id).map(({ name, address }) => [name, address])),
      ]),
  )
