import type { ReadInputOf } from '@grotti/shared/operations'

import { and, asc, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Settings } from './settings.ts'
import type { Doing } from './sight.ts'

import { identity, passkey } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { digestOf } from '../tokens.ts'
import { forgetGooglePicture } from './pictures.ts'
import { endOtherSessions } from './sessions.ts'

export const GOOGLE = 'google'

export const ownService = (address: string): string =>
  `oidc:${URL.canParse(address) ? new URL(address).href : address}`

export const partyOf = (address: string | null): { id: string; origin: string } | undefined =>
  address === null || !URL.canParse(address)
    ? undefined
    : { id: new URL(address).hostname, origin: new URL(address).origin }

const identityId = (provider: string, subject: string): string =>
  digestOf(`${provider} ${subject}`).slice(0, 40)

const whereIdentity = (provider: string, subject: string) =>
  and(eq(identity.provider, provider), eq(identity.subject, subject))

const identityWorks = (settings: Settings, provider: string): boolean =>
  provider === GOOGLE
    ? settings.google_on
    : settings.oidc_on && settings.oidc_address !== null && provider === ownService(settings.oidc_address)

export const waysOf = (db: Database, settings: Settings, account_id: string) => {
  const rp_id = partyOf(settings.address)?.id
  const passkeys = db
    .select()
    .from(passkey)
    .where(eq(passkey.account_id, account_id))
    .orderBy(asc(passkey.created_at))
    .all()
  const identities = db
    .select()
    .from(identity)
    .where(eq(identity.account_id, account_id))
    .orderBy(asc(identity.created_at))
    .all()

  return [
    ...passkeys.map(({ id, name, created_at, last_used_at, rp_id: made_for }) => ({
      id,
      kind: 'passkey',
      name,
      works: made_for === rp_id,
      created_at,
      last_used_at,
    })),
    ...identities.map(({ provider, subject, email, name, created_at, last_used_at }) => ({
      id: identityId(provider, subject),
      kind: provider === GOOGLE ? GOOGLE : 'oidc',
      name: email ?? name ?? subject,
      works: identityWorks(settings, provider),
      created_at,
      last_used_at,
    })),
  ]
}

export const canSignIn = (db: Database, settings: Settings, account_id: string): boolean =>
  waysOf(db, settings, account_id).some(({ works }) => works)

export const removeWay = (
  db: Database,
  settings: Settings,
  { account: { id: account_id }, session }: Viewer,
  { sign_in_id }: ReadInputOf<'remove_sign_in'>,
  doing: Doing,
) => {
  const ways = waysOf(db, settings, account_id)
  const removed = ways.find(({ id }) => id === sign_in_id)
  if (removed === undefined) throw refused('not_found')

  const left = ways.filter(({ id }) => id !== sign_in_id)
  if (removed.works && !left.some(({ works }) => works)) {
    throw refused('conflict', 'This is the last way to sign in that works. Add another one first')
  }

  db.delete(passkey).where(eq(passkey.id, sign_in_id)).run()
  const theirs = db.select().from(identity).where(eq(identity.account_id, account_id)).all()
  for (const { provider, subject } of theirs) {
    if (identityId(provider, subject) === sign_in_id) {
      db.delete(identity).where(whereIdentity(provider, subject)).run()
    }
  }
  if (removed.kind === GOOGLE) forgetGooglePicture(db, account_id, doing)
  endOtherSessions(db, account_id, session)

  return left
}

export interface Profile {
  provider: string
  subject: string
  email: string | null
  name: string | null
  picture: string | null
}

export const accountWith = (db: Database, { provider, subject }: Profile): string | undefined =>
  db.select().from(identity).where(whereIdentity(provider, subject)).get()?.account_id

export const linkIdentity = (
  db: Database,
  account_id: string,
  { provider, subject, email, name }: Profile,
  at: string,
): void => {
  db.insert(identity)
    .values({ provider, subject, email, name, account_id, created_at: at, last_used_at: at })
    .run()
}

export const noteIdentityUsed = (
  db: Database,
  { provider, subject, email, name }: Profile,
  at: string,
): void => {
  db.update(identity).set({ email, name, last_used_at: at }).where(whereIdentity(provider, subject)).run()
}
