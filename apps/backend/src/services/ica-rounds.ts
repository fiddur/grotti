import type { OutputOf, ReadInputOf } from '@grotti/shared/operations'

import { and, eq, max } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Synced } from './ica-sync.ts'

import { account, change, icaConnection, icaLink } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { listSeen, listsSeenBy } from './access.ts'
import { authorOf } from './authors.ts'
import { askerFor, mustBeOn } from './ica-accounts.ts'
import { goodsAreOld, readGoods } from './ica-goods.ts'
import { linkIn, linkOf, startLink, stopLink, syncLink } from './ica-links.ts'
import { icaListWith, listsAtIca, makeListAtIca } from './ica.ts'
import { settingsOf } from './settings.ts'

type Link = typeof icaLink.$inferSelect

const SECOND = 1000

const MINUTE = 60 * SECOND

const AFTER_A_CHANGE = 3 * SECOND

const AGAIN = 15 * SECOND

const WHEN_OPEN = 30 * SECOND

const OTHERWISE = 5 * MINUTE

const LONGEST_REST = 60 * MINUTE

const GOODS_AGAIN = 24 * 60 * MINUTE

const runRound = async (deps: Deps, link: Link): Promise<Synced | undefined> => {
  const result: { synced?: Synced } = {}
  await deps.renewals(`ica round ${link.list_id}`, async () => {
    const ica = icaListWith(deps, askerFor(deps, link.account_id), link.ica_list_id)
    result.synced = await syncLink(deps, link, ica).finally(() => deps.live.wake())
  })

  return result.synced
}

export const syncNow = async (
  { deps, viewer }: SignedInCall,
  { list_id }: ReadInputOf<'sync_ica_now'>,
): Promise<OutputOf<'sync_ica_now'>> => {
  const { db } = deps
  mustBeOn(db)
  listSeen(db, viewer, list_id)
  const link = linkOf(db, list_id)
  if (link === undefined) throw refused('not_found', 'The list is not linked to ICA')
  await runRound(deps, link)

  return linkIn(db, viewer, list_id)
}

export const linkList = async (
  call: SignedInCall,
  { list_id, ica_list_id, new_name }: ReadInputOf<'link_ica_list'>,
): Promise<() => OutputOf<'link_ica_list'>> => {
  const { deps, viewer, now } = call
  const { db } = deps
  const { id: account_id } = viewer.account
  mustBeOn(db)
  if ((ica_list_id === undefined) === (new_name === undefined)) {
    throw refused('bad_request', 'Give either ica_list_id or new_name')
  }
  listSeen(db, viewer, list_id)
  if (linkOf(db, list_id) !== undefined) throw refused('conflict', 'The list is linked to ICA already')

  const ask_ica = askerFor(deps, account_id)
  const chosen =
    new_name === undefined
      ? (await listsAtIca(ask_ica)).find(({ id }) => id === ica_list_id?.toUpperCase())
      : { id: await makeListAtIca(deps, ask_ica, new_name), name: new_name }
  if (chosen === undefined) throw refused('not_found', 'There is no such list at ICA')

  return () => {
    listSeen(db, viewer, list_id)
    const doing = { by: authorOf(db, call).id, at: now.toISOString() }
    startLink(db, { list_id, account_id, ica_list_id: chosen.id, ica_name: chosen.name }, doing)

    return linkIn(db, viewer, list_id)
  }
}

interface Held {
  goes_with: string
  seen: number
  noted: number
  changed_at: number
  last_at: number
  has_more: boolean
  failures: number
  is_running: boolean
}

const newestOn = (db: Database, list_id: string): number =>
  db
    .select({ seq: max(change.seq) })
    .from(change)
    .where(and(eq(change.list_id, list_id), eq(change.kind, 'item')))
    .get()?.seq ?? 0

interface Followed {
  link: Link
  connected_at: string
  paused_at: string | null
}

const everyLink = (db: Database): Followed[] =>
  db
    .select({ link: icaLink, connected_at: icaConnection.connected_at, paused_at: account.paused_at })
    .from(icaLink)
    .innerJoin(account, eq(account.id, icaLink.account_id))
    .innerJoin(icaConnection, eq(icaConnection.account_id, icaLink.account_id))
    .all()

const isFollowed = ({ link, paused_at }: Followed): boolean =>
  link.state !== 'sign_in_again' && paused_at === null

const forgetUnseen = ({ db, live, now }: Deps, links: readonly Followed[]): void => {
  const unseen = links
    .map(({ link }) => link)
    .filter(({ account_id, list_id }) => listsSeenBy(db, account_id, list_id).length === 0)
  if (unseen.length === 0) return
  const doing = { by: null, at: now().toISOString() }
  db.transaction(
    () => {
      for (const { list_id } of unseen) stopLink(db, list_id, doing)
    },
    { behavior: 'immediate' },
  )
  live.wake()
}

const dueAt = (held: Held, is_open: boolean): number => {
  const { seen, noted, changed_at, last_at, has_more, failures } = held
  const rest = is_open ? WHEN_OPEN : OTHERWISE
  if (failures > 0) return last_at + Math.min(LONGEST_REST, WHEN_OPEN * 2 ** Math.min(failures - 1, 10))
  if (noted > seen) return changed_at + AFTER_A_CHANGE

  return last_at + (has_more ? AGAIN : rest)
}

export const createIcaRounds = (deps: Deps, tell: (failure: unknown) => void) => {
  const all = new Map<string, Held>()
  const goods = { asked_at: 0 }

  const heldFor = ({ list_id, account_id, ica_list_id }: Link): Held => {
    const goes_with = `${account_id} ${ica_list_id}`
    const known = all.get(list_id)
    if (known?.goes_with === goes_with) return known
    const held = {
      goes_with,
      seen: 0,
      noted: 0,
      changed_at: 0,
      last_at: 0,
      has_more: true,
      failures: 0,
      is_running: false,
    }
    all.set(list_id, held)

    return held
  }

  const run = async (link: Link, held: Held): Promise<void> => {
    held.is_running = true
    try {
      const synced = await runRound(deps, link)
      held.failures = 0
      held.has_more = typeof synced !== 'object' || synced.has_more
      if (typeof synced === 'object') held.seen = synced.seen
    } catch (failure) {
      held.failures += 1
      tell(failure)
    } finally {
      held.last_at = deps.now().getTime()
      held.is_running = false
    }
  }

  const keepGoods = async ({ account_id }: Link): Promise<void> => {
    const now = deps.now()
    if (now.getTime() - goods.asked_at < GOODS_AGAIN || !goodsAreOld(deps.db, now)) return
    goods.asked_at = now.getTime()
    await readGoods(deps, account_id).catch(tell)
  }

  const runAndKeepGoods = async (link: Link, held: Held): Promise<void> => {
    await run(link, held)
    if (held.failures === 0) await keepGoods(link)
  }

  const catchUpWith = (held: Held, { link, connected_at }: Followed): void => {
    const fetched_at = Date.parse(link.last_fetched_at ?? '')
    if (fetched_at > held.last_at) {
      Object.assign(held, { failures: 0, last_at: fetched_at, has_more: link.state !== 'in_step' })
    }
    if (held.failures > 0 && Date.parse(connected_at) > held.last_at) {
      Object.assign(held, { failures: 0, last_at: 0 })
    }
  }

  const tick = async (): Promise<void> => {
    const { db } = deps
    if (!settingsOf(db).ica_on) return
    const every = everyLink(db)
    const followed = every.filter(isFollowed)
    forgetUnseen(
      deps,
      every.filter((one) => !isFollowed(one)),
    )
    const linked = new Set(followed.map(({ link }) => link.list_id))
    for (const list_id of all.keys()) if (!linked.has(list_id)) all.delete(list_id)

    const now = deps.now().getTime()
    const due = followed.flatMap((one) => {
      const { link } = one
      const held = heldFor(link)
      const newest = newestOn(db, link.list_id)
      if (newest !== held.noted) {
        held.noted = newest
        held.changed_at = now
      }
      if (!held.is_running) catchUpWith(held, one)

      return !held.is_running && now >= dueAt(held, deps.live.openOn(link.list_id).length > 0)
        ? [runAndKeepGoods(link, held)]
        : []
    })
    await Promise.all(due)
  }

  return { tick }
}
