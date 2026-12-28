import type { OutputOf, ReadInputOf } from '@grotti/shared/operations'

import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { AskIca, IcaKeys } from './ica.ts'

import { icaConnection, icaLink } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { icaStatus, isSignedInAtIca, markLinks, stopLink } from './ica-links.ts'
import {
  askIcaWith,
  giveBackIcaKeys,
  IcaKeysSchema,
  listsAtIca,
  personalNumberIn,
  renewIcaKeys,
  signInToIca,
} from './ica.ts'
import { dropNotices, giveNotice } from './notices.ts'
import { seal, unseal } from './secrets.ts'
import { settingsOf } from './settings.ts'

type Asker = Pick<Deps, 'db' | 'key' | 'now' | 'ask_outside' | 'renewals'>

const ICA = 'ICA'

const MOST_SIGN_INS = 5

const SIGN_IN_MINUTES = 15

const MARGIN = 60 * 1000

const purposeOf = (account_id: string): string => `ica ${account_id}`

const sealed = ({ key }: Pick<Deps, 'key'>, account_id: string, keys: IcaKeys): string =>
  seal(key, purposeOf(account_id), JSON.stringify(keys))

const rowOf = (db: Database, account_id: string) =>
  db.select().from(icaConnection).where(eq(icaConnection.account_id, account_id)).get()

const keysOf = ({ db, key }: Pick<Deps, 'db' | 'key'>, account_id: string): IcaKeys | undefined => {
  const secret = rowOf(db, account_id)?.refresh_secret ?? undefined
  const text = secret === undefined ? undefined : unseal(key, purposeOf(account_id), secret)

  return text === undefined ? undefined : IcaKeysSchema.parse(JSON.parse(text))
}

export const signInAgain = () => refused('conflict', 'ICA has to be signed in to again')

export const mustBeOn = (db: Database): void => {
  if (!settingsOf(db).ica_on) throw refused('conflict', 'ICA is turned off on this server')
}

const loseKeys = ({ db }: Pick<Deps, 'db'>, account_id: string, at: string): void => {
  const lost = db
    .update(icaConnection)
    .set({ refresh_secret: null, state: 'sign_in_again' })
    .where(eq(icaConnection.account_id, account_id))
    .run()
  if (lost.changes === 0) return
  markLinks(db, { account_id, state: 'sign_in_again' }, { by: null, at })
  giveNotice(db, { account_id, kind: 'app_stopped', name: ICA }, { by: null, at })
}

const renew = async (deps: Asker, account_id: string): Promise<void> => {
  const { db, now } = deps
  const before = rowOf(db, account_id)?.refresh_secret
  const keys = keysOf(deps, account_id)
  const renewed = keys === undefined ? 'sign_in_again' : await renewIcaKeys(deps, keys)
  db.transaction(
    () => {
      if (rowOf(db, account_id)?.refresh_secret !== before) return
      if (renewed === 'sign_in_again') loseKeys(deps, account_id, now().toISOString())
      else {
        db.update(icaConnection)
          .set({ refresh_secret: sealed(deps, account_id, renewed) })
          .where(eq(icaConnection.account_id, account_id))
          .run()
      }
    },
    { behavior: 'immediate' },
  )
}

const accessFor = async (deps: Asker, account_id: string, tried?: string): Promise<string> => {
  if (!isSignedInAtIca(deps.db, account_id)) throw signInAgain()
  const held = keysOf(deps, account_id)
  const lasts = held !== undefined && Date.parse(held.ends_at) > deps.now().getTime() + MARGIN
  if (lasts && held.access !== tried) return held.access

  await deps.renewals(purposeOf(account_id), () => renew(deps, account_id))
  const renewed = keysOf(deps, account_id)
  if (renewed === undefined) throw signInAgain()

  return renewed.access
}

export const askerFor =
  (deps: Asker, account_id: string): AskIca =>
  async (path, body) => {
    const access = await accessFor(deps, account_id)
    const answer = await askIcaWith(deps, access, path, body)
    if (answer.status !== 401) return answer

    return askIcaWith(deps, await accessFor(deps, account_id, access), path, body)
  }

const giveBack = (deps: Asker, keys: IcaKeys | undefined): void => {
  if (keys !== undefined) void giveBackIcaKeys(deps, keys).catch(() => undefined)
}

export const connectIca = async (
  { deps, viewer, now }: SignedInCall,
  { personal_number: given, password }: ReadInputOf<'connect_ica'>,
): Promise<() => OutputOf<'connect_ica'>> => {
  const { db, attempts } = deps
  const { id: account_id } = viewer.account
  mustBeOn(db)
  const personal_number = personalNumberIn(given, now)
  if (personal_number === undefined) throw refused('bad_request', 'That is not a personal number')
  if (attempts.add(purposeOf(account_id), SIGN_IN_MINUTES) > MOST_SIGN_INS) throw refused('too_many')
  const keys = await signInToIca(deps, { personal_number, password })
  attempts.takeBack(purposeOf(account_id))

  return () => {
    const before = keysOf(deps, account_id)
    const at = now.toISOString()
    const held = {
      refresh_secret: sealed(deps, account_id, keys),
      state: 'connected' as const,
      connected_at: at,
    }
    db.insert(icaConnection)
      .values({ account_id, ...held })
      .onConflictDoUpdate({ target: icaConnection.account_id, set: held })
      .run()
    markLinks(db, { account_id, state: 'waiting' }, { by: null, at })
    dropNotices(db, { app_stopped: ICA, account_id }, { by: null, at })
    giveBack(deps, before)

    return icaStatus(db, viewer)
  }
}

export const keysToGiveBack = (deps: Asker, account_id: string): (() => void) => {
  const keys = keysOf(deps, account_id)

  return () => giveBack(deps, keys)
}

export const disconnectIca = ({ deps, viewer, now }: SignedInCall): { done: true } => {
  const { db } = deps
  const { id: account_id } = viewer.account
  const doing = { by: null, at: now.toISOString() }
  const giveKeysBack = keysToGiveBack(deps, account_id)
  const links = db.select().from(icaLink).where(eq(icaLink.account_id, account_id)).all()
  for (const { list_id } of links) stopLink(db, list_id, doing)
  db.delete(icaConnection).where(eq(icaConnection.account_id, account_id)).run()
  dropNotices(db, { app_stopped: ICA, account_id }, doing)
  giveKeysBack()

  return { done: true }
}

export const listIcaLists = async ({ deps, viewer }: SignedInCall): Promise<OutputOf<'list_ica_lists'>> => {
  mustBeOn(deps.db)

  return { lists: await listsAtIca(askerFor(deps, viewer.account.id)) }
}
