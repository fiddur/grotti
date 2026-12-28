import { and, eq, gt } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { AccountRow } from './accounts.ts'

import { account, deviceLink } from '../db/schema.ts'
import { digestOf, mintToken } from '../tokens.ts'
import { linkTo } from './settings.ts'
import { newCode, plainCode } from './setup.ts'

const MINUTE = 60 * 1000

const LINK_LASTS = 10 * MINUTE

const CODE_LASTS = 60 * MINUTE

type LinkKind = (typeof deviceLink.$inferInsert)['kind']

const keep = (
  db: Database,
  link: { account_id: string; kind: LinkKind; token_hash: string; made_by: string | null; until: Date },
) => {
  const { until, token_hash, made_by, account_id, kind } = link
  const set = { token_hash, made_by, expires_at: until.toISOString() }
  db.insert(deviceLink)
    .values({ account_id, kind, ...set })
    .onConflictDoUpdate({ target: [deviceLink.account_id, deviceLink.kind], set })
    .run()

  return set.expires_at
}

const makeLink = (db: Database, path: string, kind: LinkKind, account_id: string, by: string, now: Date) => {
  const { token, token_hash } = mintToken()
  const until = new Date(now.getTime() + LINK_LASTS)

  return {
    url: linkTo(db, path, token),
    expires_at: keep(db, { account_id, kind, token_hash, made_by: by, until }),
  }
}

export const makePhoneLink = (db: Database, { account: { id } }: Viewer, now: Date) =>
  makeLink(db, '/app/link', 'phone', id, id, now)

export const makeLockedOutLink = (db: Database, account_id: string, by: string, now: Date) =>
  makeLink(db, '/sign-in/link', 'locked_out', account_id, by, now)

export const forgetLinksBy = (db: Database, account_id: string): void => {
  db.delete(deviceLink).where(eq(deviceLink.made_by, account_id)).run()
}

const codeHash = (code: string): string => digestOf(`code ${plainCode(code)}`)

export const makeRecoveryCode = (db: Database, account_id: string, now: Date): string => {
  const code = newCode()
  const until = new Date(now.getTime() + CODE_LASTS)
  keep(db, { account_id, kind: 'locked_out', token_hash: codeHash(code), made_by: null, until })

  return code
}

const behind = (db: Database, token_hash: string, kind: LinkKind, now: Date): AccountRow | undefined => {
  const found = db
    .select({ account })
    .from(deviceLink)
    .innerJoin(account, eq(account.id, deviceLink.account_id))
    .where(
      and(
        eq(deviceLink.token_hash, token_hash),
        eq(deviceLink.kind, kind),
        gt(deviceLink.expires_at, now.toISOString()),
      ),
    )
    .get()?.account

  return found?.paused_at === null ? found : undefined
}

export const readLink = (db: Database, token: string, now: Date): AccountRow | undefined =>
  behind(db, digestOf(token), 'locked_out', now)

const spend = (db: Database, token_hash: string, kind: LinkKind, now: Date): AccountRow | undefined => {
  const found = behind(db, token_hash, kind, now)
  if (found !== undefined) db.delete(deviceLink).where(eq(deviceLink.token_hash, token_hash)).run()

  return found
}

export const spendLink = (db: Database, token: string, kind: LinkKind, now: Date): AccountRow | undefined =>
  spend(db, digestOf(token), kind, now)

export const spendCode = (db: Database, code: string, now: Date): AccountRow | undefined =>
  spend(db, codeHash(code), 'locked_out', now)
