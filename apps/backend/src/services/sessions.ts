import type { Database } from '../db/client.ts'

import { session } from '../db/schema.ts'
import { mintToken } from '../tokens.ts'

const DAYS = 90

const DAY = 24 * 60 * 60 * 1000

export const startSession = (db: Database, account_id: string, now: Date): string => {
  const { token, token_hash } = mintToken()
  db.insert(session)
    .values({
      token_hash,
      account_id,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + DAYS * DAY).toISOString(),
    })
    .run()

  return token
}
