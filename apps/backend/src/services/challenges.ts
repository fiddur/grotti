import { and, eq, gt, lt } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { challenge } from '../db/schema.ts'

const LASTS = 10 * 60 * 1000

export const CHALLENGE_SECONDS = LASTS / 1000

type NewChallenge = Omit<typeof challenge.$inferInsert, 'expires_at'>

export const keepChallenge = (db: Database, made: NewChallenge, now: Date): void => {
  db.delete(challenge).where(lt(challenge.expires_at, now.toISOString())).run()
  db.insert(challenge)
    .values({ ...made, expires_at: new Date(now.getTime() + LASTS).toISOString() })
    .run()
}

const isGood = (value: string, purpose: string, now: Date) =>
  and(
    eq(challenge.challenge, value),
    eq(challenge.purpose, purpose),
    gt(challenge.expires_at, now.toISOString()),
  )

export const readChallenge = (db: Database, value: string, purpose: string, now: Date) =>
  db
    .select()
    .from(challenge)
    .where(isGood(value, purpose, now))
    .get()

export const spendChallenge = (db: Database, value: string, purpose: string, now: Date) =>
  db
    .delete(challenge)
    .where(isGood(value, purpose, now))
    .returning()
    .get()
