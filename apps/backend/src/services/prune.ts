import { and, gte, isNotNull, lt, max, min } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { change, item, list, notice, sentChange } from '../db/schema.ts'
import { oldestSeq } from './changes.ts'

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

export const prune = (db: Database, now: Date): void =>
  db.transaction(
    () => {
      const before = new Date(now.getTime() - KEPT_FOR).toISOString()
      db.delete(sentChange).where(lt(sentChange.received_at, before)).run()
      db.delete(notice)
        .where(and(isNotNull(notice.dismissed_at), lt(notice.dismissed_at, before)))
        .run()
      db.delete(list)
        .where(and(isNotNull(list.deleted_at), lt(list.deleted_at, before)))
        .run()
      pruneChanges(db, before)
      db.delete(item)
        .where(and(lt(item.removed_at, before), lt(item.seq, oldestSeq(db))))
        .run()
    },
    { behavior: 'immediate' },
  )
