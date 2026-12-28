import type { ListSummary } from '@grotti/shared'

import { hasRight } from '@grotti/shared'
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { author, change, icaLink, item, itemPart, itemTick, thing } from '../db/schema.ts'
import { asAuthor } from './authors.ts'
import { feedersOf } from './feeders.ts'
import { nameOn, readItems } from './items.ts'
import { guestsOn, peopleOn, personById } from './people.ts'
import { presenceOn } from './presence.ts'

export type Reading = Pick<SignedInCall, 'deps' | 'viewer' | 'now'>

const countOf = (db: Database, list_id: string): Pick<ListSummary, 'left' | 'ticked'> => {
  const rows = db
    .select({
      id: item.id,
      is_ticked: sql<number>`exists (select 1 from ${itemTick} where ${itemTick.item_id} = ${item.id})`,
      is_needed: sql<number>`exists (select 1 from ${itemPart} where ${itemPart.item_id} = ${item.id} and ${itemPart.kind} = 'need')`,
    })
    .from(item)
    .where(and(eq(item.list_id, list_id), isNull(item.removed_at)))
    .all()
  const open = rows.filter(({ is_ticked }) => is_ticked === 0)
  const needed = open.filter(({ is_needed }) => is_needed === 1).map(({ id }) => id)
  const covered = needed.length === 0 ? [] : readItems(db, needed, null).filter(({ enough }) => enough)

  return { left: open.length - covered.length, ticked: rows.length - open.length }
}

const latestOn = (db: Database, list: SeenList['list']): ListSummary['latest'] => {
  const last = db
    .select({ change, author, name: item.name, thing })
    .from(change)
    .innerJoin(author, eq(author.id, change.by))
    .leftJoin(item, eq(item.id, change.object_id))
    .leftJoin(thing, eq(thing.id, item.thing_id))
    .where(and(eq(change.list_id, list.id), eq(change.kind, 'item'), isNotNull(change.did)))
    .orderBy(desc(change.seq))
    .limit(1)
    .get()
  if (last === undefined || last.change.did === null) return null

  return {
    by: asAuthor(last.author),
    at: last.change.made_at,
    did: last.change.did,
    name: last.name === null ? null : nameOn(list, last.name, last.thing),
  }
}

const NOBODY = {
  made_by: null,
  people: [],
  guests: [],
  fed_by: [],
  here: [],
  ticking: null,
  latest: null,
} satisfies Partial<ListSummary>

export const summaryOf = (
  { deps, viewer, now }: Reading,
  { list, seen_as, can_manage }: SeenList,
): ListSummary => {
  const { db } = deps
  const { id, seq, name, sort, lang, household_id, made_by, deleted_at } = list
  const link = db.select().from(icaLink).where(eq(icaLink.list_id, id)).get()
  const own = {
    id,
    seq,
    name,
    sort,
    lang,
    household_id: seen_as === 'guest' ? null : household_id,
    seen_as,
    can_manage,
    ...countOf(db, id),
    ica_name: link?.ica_name ?? null,
    ica_state: link?.state,
    deleted_at,
  }

  return hasRight(viewer.rights, 'lists:read')
    ? {
        ...own,
        made_by: personById(db, made_by),
        people: peopleOn(db, list),
        guests: guestsOn(db, id),
        fed_by: feedersOf(db, id),
        latest: latestOn(db, list),
        ica_through: (link === undefined ? null : personById(db, link.account_id)) ?? undefined,
        ...presenceOn(deps, list, now),
      }
    : { ...own, ...NOBODY }
}
