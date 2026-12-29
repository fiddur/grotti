import type { Kept, Notice } from '@grotti/shared'

import { and, desc, eq, inArray, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Doing } from './sight.ts'

import { author, item, notice, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { asAuthor } from './authors.ts'
import { logChange } from './changes.ts'
import { mayRead } from './readable.ts'

type NewNotice = Omit<typeof notice.$inferInsert, 'id' | 'at' | 'by' | 'dismissed_at'>

export const logNotice = (db: Database, id: string, account_id: string, { by, at }: Doing): void => {
  logChange(db, { at, made_at: at, by, kind: 'notice', object_id: id, account_id })
}

export const giveNotice = (db: Database, made: NewNotice, doing: Doing): void => {
  const id = newId()
  db.insert(notice)
    .values({ id, ...made, ...doing })
    .run()
  logNotice(db, id, made.account_id, doing)
}

const noticesOf = (db: Database, viewer: Viewer): Notice[] => {
  const reads = mayRead(db, viewer)

  return db
    .select({ notice, author, item: item.kept, thing: thing.kept })
    .from(notice)
    .leftJoin(author, eq(author.id, notice.by))
    .leftJoin(item, eq(item.id, notice.item_id))
    .leftJoin(thing, eq(thing.id, notice.thing_id))
    .where(and(eq(notice.account_id, viewer.account.id), isNull(notice.dismissed_at)))
    .orderBy(desc(notice.at))
    .all()
    .filter((row) => reads(row.notice))
    .map((row) => {
      const { id, kind, at, name, list_id, household_id, item_id, thing_id } = row.notice
      const kept: Kept | null = row.item ?? row.thing

      return {
        id,
        kind,
        at,
        by: row.author === null ? null : asAuthor(row.author),
        name,
        list_id,
        household_id,
        item_id,
        thing_id,
        kept,
      }
    })
}

export const noticesNow = (
  db: Database,
  viewer: Viewer,
  ids: readonly string[],
): Map<string, Notice | null> => {
  const reads = mayRead(db, viewer)
  const open = new Map(noticesOf(db, viewer).map((one) => [one.id, one]))
  const rows = db
    .select()
    .from(notice)
    .where(and(eq(notice.account_id, viewer.account.id), inArray(notice.id, [...ids])))
    .all()

  return new Map(rows.filter(reads).map(({ id }) => [id, open.get(id) ?? null]))
}

type About =
  | { item_id: string }
  | { thing_id: string }
  | { deleted_list_id: string }
  | { app_signed_out: string; account_id: string }

const isAbout = (about: About) => {
  if ('item_id' in about) return eq(notice.item_id, about.item_id)
  if ('thing_id' in about) return eq(notice.thing_id, about.thing_id)

  if ('app_signed_out' in about) {
    return and(
      eq(notice.kind, 'app_stopped'),
      eq(notice.name, about.app_signed_out),
      isNull(notice.list_id),
      eq(notice.account_id, about.account_id),
    )
  }

  return and(eq(notice.kind, 'deleted_list_changed'), eq(notice.list_id, about.deleted_list_id))
}

export const dropNotices = (db: Database, about: About, doing: Doing): void => {
  const dropped = db
    .update(notice)
    .set({ dismissed_at: doing.at })
    .where(and(isAbout(about), isNull(notice.dismissed_at)))
    .returning()
    .all()
  for (const { id, account_id } of dropped) logNotice(db, id, account_id, doing)
}

export const listNotices = (db: Database, viewer: Viewer) => ({ notices: noticesOf(db, viewer) })

export const dismissNotice = (
  db: Database,
  viewer: Viewer,
  notice_id: string,
  doing: Doing,
): { done: true } => {
  if (!noticesOf(db, viewer).some(({ id }) => id === notice_id)) throw refused('not_found')
  db.update(notice).set({ dismissed_at: doing.at }).where(eq(notice.id, notice_id)).run()
  logNotice(db, notice_id, viewer.account.id, doing)

  return { done: true }
}
