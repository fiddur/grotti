import type { ProviderDoor, ProviderKey, SignInProblem } from '@grotti/shared'

import { langs } from '@grotti/shared'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Door } from './doors.ts'
import type { Profile } from './ways.ts'

import { refusalIn, refused } from '../refusal.ts'
import { digestOf, newId } from '../tokens.ts'
import { accountById } from './accounts.ts'
import { authorOfAccount } from './authors.ts'
import { keepChallenge, spendChallenge } from './challenges.ts'
import { checkDoor, enterThrough } from './doors.ts'
import { acceptInvite, workingInvite } from './invites.ts'
import { askGooglePicture, saveGooglePicture } from './pictures.ts'
import { addressToAsk, newVerifier, profileFrom, providerOf } from './providers.ts'
import { accountWith, linkIdentity, noteIdentityUsed } from './ways.ts'

const KeptSchema = z.object({
  verifier: z.string(),
  door: z.enum(['sign_in', 'join', 'sign_up', 'add']),
  lang: z.enum(langs),
  own_lang: z.enum(langs).optional(),
  next: z.string().optional(),
})

type Kept = z.output<typeof KeptSchema>

const packed = (kept: Kept): string => Buffer.from(JSON.stringify(kept)).toString('base64url')

const unpacked = (cookie: string | undefined): Kept | undefined => {
  try {
    return KeptSchema.safeParse(JSON.parse(Buffer.from(cookie ?? '', 'base64url').toString('utf8'))).data
  } catch {
    return undefined
  }
}

const purposeOf = (key: ProviderKey, door: Kept['door']): string => `${key} ${door}`

export const startAsking = async (
  deps: Deps,
  key: ProviderKey,
  door: ProviderDoor,
  account_id: string | null,
  now: Date,
): Promise<{ url: string; kept: string }> => {
  const { db } = deps
  const provider = providerOf(deps, key)
  if (provider === undefined) throw refused('conflict', 'This way to sign in is turned off')

  const token_hash = door.for === 'join' ? digestOf(door.token) : null
  if (token_hash !== null) workingInvite(db, token_hash, now)
  if (door.for === 'sign_up') checkDoor(db, { for: 'sign_up' }, now)

  const state = randomBytes(32).toString('base64url')
  const verifier = newVerifier()
  const url = await addressToAsk(deps, provider, { state, verifier }).catch((failure: unknown) => {
    throw Object.assign(refused('other_server_failed', 'The sign-in service does not answer as it should'), {
      cause: failure,
    })
  })
  keepChallenge(
    db,
    {
      challenge: state,
      purpose: purposeOf(key, door.for),
      nonce: digestOf(verifier),
      account_id,
      token_hash,
      name: 'name' in door ? door.name : null,
    },
    now,
  )

  return {
    url,
    kept: packed({
      verifier,
      door: door.for,
      lang: door.lang,
      own_lang: door.own_lang,
      ...('next' in door && door.next !== undefined ? { next: door.next } : {}),
    }),
  }
}

type Spent = NonNullable<ReturnType<typeof spendChallenge>>

type ProblemPage = '/sign-in' | '/account' | '/join'

export type Outcome =
  | { account_id: string; starts_session: boolean; next: string; picture_failure?: unknown }
  | { problem: SignInProblem; page: ProblemPage; next?: string; failure?: unknown }

const problemPages = { sign_in: '/sign-in', sign_up: '/sign-in', join: '/join', add: '/account' } as const

const pageFor = ({ next }: Kept, { household_id }: { household_id: string | null }): string =>
  next ?? (household_id === null ? '/' : `/?household=${household_id}`)

const addTo = (
  db: Database,
  { account_id }: Spent,
  profile: Profile,
  signed_in_id: string | null,
  at: string,
): Outcome => {
  if (account_id === null || account_id !== signed_in_id) {
    return { problem: 'not_signed_in', page: '/sign-in' }
  }
  const holder = accountWith(db, profile)
  if (holder !== undefined && holder !== account_id) return { problem: 'taken', page: '/account' }
  if (holder === undefined) linkIdentity(db, account_id, profile, at)

  return { account_id, starts_session: false, next: '/account' }
}

const settle = (db: Database, page: ProblemPage, act: () => Outcome): Outcome => {
  try {
    return db.transaction(act, { behavior: 'immediate' })
  } catch (failure) {
    const error = refusalIn(failure)?.error
    if (error === 'not_found') return { problem: 'invite_gone', page }
    if (error === 'not_allowed') return { problem: 'nobody_can_join', page }
    throw failure
  }
}

const arrive = (db: Database, kept: Kept, spent: Spent, profile: Profile, now: Date): Outcome => {
  const at = now.toISOString()
  const holder = accountWith(db, profile)
  const door: Door | undefined =
    spent.token_hash === null
      ? kept.door === 'sign_up'
        ? { for: 'sign_up' }
        : undefined
      : { for: 'join', token_hash: spent.token_hash }

  if (holder !== undefined) {
    const account = accountById(db, holder)
    if (account === undefined || account.paused_at !== null) return { problem: 'paused', page: '/sign-in' }
    noteIdentityUsed(db, profile, at)
    if (door?.for !== 'join') return { account_id: holder, starts_session: true, next: kept.next ?? '/' }
    const joined = acceptInvite(db, { token_hash: door.token_hash, account_id: holder, is_new: false }, now, {
      by: authorOfAccount(db, account).id,
      at,
    })

    return { account_id: holder, starts_session: true, next: pageFor(kept, joined) }
  }

  if (door === undefined) {
    return {
      problem: 'not_linked',
      page: '/sign-in',
      ...(kept.next === undefined ? {} : { next: kept.next }),
    }
  }

  const id = newId()
  const name = spent.name ?? profile.name ?? 'Grotti'
  const entered = enterThrough(
    db,
    door,
    { id, name, lang: kept.lang, own_lang: kept.own_lang, email: profile.email },
    now,
  )
  linkIdentity(db, id, profile, at)

  return { account_id: id, starts_session: true, next: pageFor(kept, entered) }
}

const takePicture = async (
  deps: Deps,
  account_id: string,
  { picture }: Profile,
  now: Date,
): Promise<{ picture_failure?: unknown }> => {
  if (picture === null) return {}
  const { db } = deps
  const asked = await askGooglePicture(deps, picture).then(
    (image) => ({ image }),
    (picture_failure: unknown) => ({ picture_failure }),
  )
  if ('picture_failure' in asked) return asked
  const { image } = asked

  db.transaction(
    () => {
      const account = accountById(db, account_id)
      if (account === undefined) return
      const by = authorOfAccount(db, account).id
      saveGooglePicture(db, account_id, image, { by, at: now.toISOString() })
    },
    { behavior: 'immediate' },
  )

  return {}
}

export const finishAsking = async (
  deps: Deps,
  key: ProviderKey,
  {
    answer,
    kept: cookie,
    signed_in_id,
  }: { answer: URLSearchParams; kept: string | undefined; signed_in_id: string | null },
  now: Date,
): Promise<Outcome> => {
  const { db } = deps
  const kept = unpacked(cookie)
  const page = problemPages[kept?.door ?? 'sign_in']
  const back = { page, ...(kept?.next === undefined ? {} : { next: kept.next }) }
  const state = answer.get('state')
  const provider = providerOf(deps, key)
  if (provider === undefined) return { problem: 'provider_off', ...back }

  const spent =
    kept === undefined || state === null
      ? undefined
      : spendChallenge(db, state, purposeOf(key, kept.door), now)
  if (kept === undefined || spent === undefined || spent.nonce !== digestOf(kept.verifier)) {
    return { problem: 'provider_failed', ...back }
  }

  try {
    const { verifier } = kept
    const profile = await profileFrom(deps, provider, { answer, state: spent.challenge, verifier })

    const outcome = settle(db, page, () =>
      kept.door === 'add'
        ? addTo(db, spent, profile, signed_in_id, now.toISOString())
        : arrive(db, kept, spent, profile, now),
    )
    if ('problem' in outcome) return outcome

    const taken = await takePicture(deps, outcome.account_id, profile, now)
    const account = accountById(db, outcome.account_id)
    if (account === undefined || account.paused_at !== null) return { problem: 'paused', page: '/sign-in' }

    return { ...outcome, ...taken }
  } catch (failure) {
    return { problem: 'provider_failed', ...back, failure }
  }
}
