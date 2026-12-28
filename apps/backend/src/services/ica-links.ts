import type { IcaLink } from '@grotti/shared'
import type { OutputOf } from '@grotti/shared/operations'

import { nameHere } from '@grotti/shared'
import { and, eq, ne } from 'drizzle-orm'
import { z } from 'zod'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenList } from './access.ts'
import type { Agreed } from './ica-rules.ts'
import type { IcaList, Synced } from './ica-sync.ts'
import type { Doing } from './sight.ts'

import { icaConnection, icaLink } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { itemFor, listSeen, listsSeen, listsSeenBy } from './access.ts'
import { authorOf } from './authors.ts'
import { namedForIca } from './ica-names.ts'
import { NOTHING_AGREED } from './ica-rules.ts'
import { syncOnce } from './ica-sync.ts'
import { readItems } from './items.ts'
import { giveNotice } from './notices.ts'
import { personById } from './people.ts'
import { settingsOf } from './settings.ts'
import { logList } from './sight.ts'

type Row = typeof icaLink.$inferSelect

const FaceSchema = z.object({
  name: z.string(),
  quantity: z.object({ amount: z.number(), unit: z.string().nullable() }).nullable(),
  is_ticked: z.boolean(),
})

const AgreedSchema = z.object({
  pairs: z.array(
    z.object({
      item_id: z.string(),
      row_id: z.string(),
      seen: z.int(),
      ours: FaceSchema,
      theirs: FaceSchema.nullable(),
      tries: z.int(),
    }),
  ),
  leaving: z.array(z.string()),
  seen: z.int(),
  read_at: z.string().nullable(),
  held: z.object({ since: z.string(), reads: z.int() }).nullable(),
  gone_since: z.string().nullable(),
})

const agreedOf = ({ agreed }: Pick<Row, 'agreed'>): Agreed => AgreedSchema.parse(agreed)

const GONE_FOR = 60 * 60 * 1000

export const linkOf = (db: Database, list_id: string): Row | undefined =>
  db.select().from(icaLink).where(eq(icaLink.list_id, list_id)).get()

const asLink = (db: Database, viewer: Viewer, seen: SeenList, row: Row): IcaLink[] => {
  const { list_id, ica_name, account_id, state, last_sent_at, last_fetched_at } = row
  const items = readItems(db, row.not_placed, null).filter(({ removed }) => removed === null)
  const names = new Map(agreedOf(row).pairs.map(({ item_id, ours }) => [item_id, ours.name]))
  const not_placed = namedForIca(db, list_id, items)
    .filter(({ one, name_there }) => names.get(one.id) === name_there)
    .map(({ one, name_there, thing_id }) => ({
      item_id: one.id,
      name: nameHere(one),
      name_there,
      thing_id: itemFor(viewer, seen, one).thing_id === null ? null : thing_id,
    }))
  const through = personById(db, account_id)

  return through === null
    ? []
    : [{ list_id, ica_name, through, state, last_sent_at, last_fetched_at, not_placed }]
}

export const isSignedInAtIca = (db: Database, account_id: string): boolean =>
  db.select().from(icaConnection).where(eq(icaConnection.account_id, account_id)).get()?.state === 'connected'

export const linkIn = (db: Database, viewer: Viewer, list_id: string): IcaLink => {
  const row = linkOf(db, list_id)
  const [link] = row === undefined ? [] : asLink(db, viewer, listSeen(db, viewer, list_id), row)
  if (link === undefined) throw refused('not_found', 'The list is not linked to ICA')

  return link
}

export const icaStatus = (db: Database, viewer: Viewer): OutputOf<'get_ica_status'> => {
  const seen = new Map(listsSeen(db, viewer).map((one) => [one.list.id, one]))

  return {
    available: settingsOf(db).ica_on,
    signed_in: isSignedInAtIca(db, viewer.account.id),
    links: db
      .select()
      .from(icaLink)
      .all()
      .flatMap((row) => {
        const its = seen.get(row.list_id)

        return its === undefined ? [] : asLink(db, viewer, its, row)
      }),
  }
}

export const startLink = (
  db: Database,
  to: Pick<Row, 'list_id' | 'account_id' | 'ica_list_id' | 'ica_name'>,
  doing: Doing,
): void => {
  const taken = db
    .select()
    .from(icaLink)
    .where(and(eq(icaLink.account_id, to.account_id), eq(icaLink.ica_list_id, to.ica_list_id)))
    .get()
  if (linkOf(db, to.list_id) !== undefined) throw refused('conflict', 'The list is linked to ICA already')
  if (taken !== undefined) throw refused('conflict', 'The list in ICA is linked to another list already')

  db.insert(icaLink)
    .values({ ...to, state: 'waiting', agreed: NOTHING_AGREED })
    .run()
  logList(db, to.list_id, doing)
}

export const markLinks = (
  db: Database,
  { account_id, from, state }: { account_id?: string; from?: Row['state']; state: Row['state'] },
  doing: Doing,
): void => {
  const marked = db
    .update(icaLink)
    .set({ state })
    .where(
      and(
        from === undefined ? ne(icaLink.state, state) : eq(icaLink.state, from),
        account_id === undefined ? undefined : eq(icaLink.account_id, account_id),
      ),
    )
    .returning()
    .all()
  for (const { list_id } of marked) logList(db, list_id, doing)
}

export const stopLink = (db: Database, list_id: string, doing: Doing): void => {
  const { changes } = db.delete(icaLink).where(eq(icaLink.list_id, list_id)).run()
  if (changes > 0) logList(db, list_id, doing)
}

export const unlinkList = (call: SignedInCall, list_id: string): { done: true } => {
  const { deps, viewer, now } = call
  const { db } = deps
  const { can_manage } = listSeen(db, viewer, list_id)
  const link = linkOf(db, list_id)
  if (link !== undefined) {
    if (!can_manage && link.account_id !== viewer.account.id) {
      throw refused(
        'not_allowed',
        'Only for the one whose ICA account it uses, and the one who made the list',
      )
    }
    stopLink(db, list_id, { by: authorOf(db, call).id, at: now.toISOString() })
  }

  return { done: true }
}

export const syncLink = async (
  deps: Deps,
  { list_id, account_id, ica_list_id, ica_name }: Row,
  ica: IcaList,
): Promise<Synced> => {
  const { db } = deps
  const isThis = and(
    eq(icaLink.list_id, list_id),
    eq(icaLink.account_id, account_id),
    eq(icaLink.ica_list_id, ica_list_id),
  )
  const update = (to: Partial<Row>): void => {
    db.update(icaLink).set(to).where(isThis).run()
  }
  const mark = (to: Partial<Row> & Pick<Row, 'state'>): void =>
    db.transaction(
      () => {
        const before = db.select().from(icaLink).where(isThis).get()
        update(to)
        const is_renamed = to.ica_name !== undefined && to.ica_name !== before?.ica_name
        if (before !== undefined && (before.state !== to.state || is_renamed)) {
          logList(db, list_id, { by: null, at: deps.now().toISOString() })
        }
      },
      { behavior: 'immediate' },
    )
  const agreed = (): Agreed | undefined => {
    const now = db.select().from(icaLink).where(isThis).get()

    return now === undefined ? undefined : agreedOf(now)
  }

  const stop = (at: string, is_gone: boolean): void =>
    db.transaction(
      () => {
        const doing = { by: null, at }
        if (is_gone && linkOf(db, list_id) !== undefined) {
          giveNotice(db, { account_id, kind: 'app_stopped', name: ica_name, list_id }, doing)
        }
        stopLink(db, list_id, doing)
      },
      { behavior: 'immediate' },
    )

  try {
    const linked = {
      list_id,
      account_id,
      agreed,
      save: (to: Agreed, not_placed?: string[]) =>
        update({ agreed: to, ...(not_placed === undefined ? {} : { not_placed }) }),
    }
    const synced = await syncOnce(deps, linked, ica)
    const now = deps.now()
    const at = now.toISOString()
    if (synced === 'cannot_see') stop(at, false)
    else if (synced === 'gone') {
      const known = agreed()
      const gone_since = known?.gone_since ?? at
      if (now.getTime() - Date.parse(gone_since) >= GONE_FOR) stop(at, true)
      else if (known !== undefined) mark({ state: 'waiting', agreed: { ...known, gone_since } })
    } else if (typeof synced !== 'string') {
      mark({
        state: synced.is_in_step ? 'in_step' : 'waiting',
        ica_name: synced.name,
        last_fetched_at: at,
        ...(synced.has_sent ? { last_sent_at: at } : {}),
      })
    }

    return synced
  } catch (failure) {
    if (listsSeenBy(db, account_id, list_id).length === 0) stop(deps.now().toISOString(), false)
    else mark({ state: isSignedInAtIca(db, account_id) ? 'waiting' : 'sign_in_again' })
    throw failure
  }
}
