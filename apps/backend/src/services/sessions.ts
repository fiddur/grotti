import { and, eq, gt, lt, ne } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { session } from '../db/schema.ts'
import { digestOf, mintToken } from '../tokens.ts'

const DAY = 24 * 60 * 60 * 1000

const LASTS = 90 * DAY

export const SESSION_SECONDS = LASTS / 1000

const after = (now: Date, time: number): string => new Date(now.getTime() + time).toISOString()

export const startSession = (db: Database, account_id: string, now: Date): string => {
  db.delete(session).where(lt(session.expires_at, now.toISOString())).run()
  const { token, token_hash } = mintToken()
  db.insert(session)
    .values({
      token_hash,
      account_id,
      created_at: now.toISOString(),
      expires_at: after(now, LASTS),
    })
    .run()

  return token
}

export const endSession = (db: Database, token: string): void => {
  db.delete(session)
    .where(eq(session.token_hash, digestOf(token)))
    .run()
}

export const endOtherSessions = (db: Database, account_id: string, kept = ''): void => {
  db.delete(session)
    .where(and(eq(session.account_id, account_id), ne(session.token_hash, kept)))
    .run()
}

export const prolongSession = (db: Database, token: string, now: Date): boolean =>
  db
    .update(session)
    .set({ expires_at: after(now, LASTS) })
    .where(
      and(
        eq(session.token_hash, digestOf(token)),
        gt(session.expires_at, now.toISOString()),
        lt(session.expires_at, after(now, LASTS - DAY)),
      ),
    )
    .run().changes > 0
