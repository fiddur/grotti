import { and, eq, exists, gte, isNotNull, isNull, lt, max, min, not } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { change, item, itemPart, list, notice, sentChange } from '../db/schema.ts'
import { oldestSeq } from './changes.ts'
import { logNotice } from './notices.ts'

const KEPT_FOR = 30 * 24 * 60 * 60 * 1000

const pruneChanges = (db: Database, before: string): void => {
  const newest = db
    .select({ seq: max(change.seq) })
    .from(change)
    .get()?.seq
  const oldest = db
    .select({ seq: min(change.seq) })
    .from(change)
    .where(gte(change.at, before))
    .get()?.seq
  const from = oldest ?? newest ?? null
  if (from !== null) db.delete(change).where(lt(change.seq, from)).run()
}

const pruneLists = (db: Database, before: string, now: Date): void => {
  const isOld = and(isNotNull(list.deleted_at), lt(list.deleted_at, before))
  const notices = db
    .select({ id: notice.id, account_id: notice.account_id })
    .from(notice)
    .innerJoin(list, eq(list.id, notice.list_id))
    .where(and(isOld, isNull(notice.dismissed_at)))
    .all()
  db.delete(list).where(isOld).run()
  for (const { id, account_id } of notices) logNotice(db, id, account_id, { by: null, at: now.toISOString() })
}

export const prune = (db: Database, now: Date): void =>
  db.transaction(
    () => {
      const before = new Date(now.getTime() - KEPT_FOR).toISOString()
      db.delete(sentChange).where(lt(sentChange.received_at, before)).run()
      db.delete(notice)
        .where(and(isNotNull(notice.dismissed_at), lt(notice.dismissed_at, before)))
        .run()
      pruneLists(db, before, now)
      pruneChanges(db, before)
      const isNeeded = exists(
        db
          .select({ id: itemPart.id })
          .from(itemPart)
          .where(and(eq(itemPart.item_id, item.id), eq(itemPart.kind, 'need'))),
      )
      db.delete(item)
        .where(and(lt(item.removed_at, before), lt(item.seq, oldestSeq(db)), not(isNeeded)))
        .run()
    },
    { behavior: 'immediate' },
  )
