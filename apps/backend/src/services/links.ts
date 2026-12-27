import { and, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { deviceLink } from '../db/schema.ts'
import { digestOf } from '../tokens.ts'

export const spendLink = (
  db: Database,
  token: string,
  kind: 'phone' | 'locked_out',
  now: Date,
): string | null => {
  const spent = db
    .delete(deviceLink)
    .where(and(eq(deviceLink.token_hash, digestOf(token)), eq(deviceLink.kind, kind)))
    .returning()
    .get()

  return spent !== undefined && spent.expires_at > now.toISOString() ? spent.account_id : null
}
