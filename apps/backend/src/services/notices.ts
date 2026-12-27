import type { Kept, Notice } from '@grotti/shared'

import { hasRight } from '@grotti/shared'
import { and, desc, eq, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Doing } from './sight.ts'

import { author, item, notice, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { householdsSeen, listsSeen } from './access.ts'
import { asAuthor } from './authors.ts'
import { logChange } from './changes.ts'

type NewNotice = Omit<typeof notice.$inferInsert, 'id' | 'at' | 'by' | 'dismissed_at'>

const logNotice = (db: Database, id: string, account_id: string, { by, at }: Doing): void => {
  logChange(db, { at, made_at: at, by, kind: 'notice', object_id: id, account_id })
}

export const giveNotice = (db: Database, made: NewNotice, doing: Doing): void => {
  const id = newId()
  db.insert(notice)
    .values({ id, ...made, ...doing })
    .run()
  logNotice(db, id, made.account_id, doing)
}

const mayRead = (db: Database, viewer: Viewer): ((row: typeof notice.$inferSelect) => boolean) => {
  if (hasRight(viewer.rights, 'account:write')) return () => true

  const lists = new Set(listsSeen(db, viewer).map(({ list: { id } }) => id))
  const households = new Set(
    hasRight(viewer.rights, 'pantry:read')
      ? householdsSeen(db, viewer).map(({ household: { id } }) => id)
      : [],
  )

  return ({ list_id, household_id }) =>
    list_id === null ? household_id !== null && households.has(household_id) : lists.has(list_id)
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
