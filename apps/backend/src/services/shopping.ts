import type { Change, Written } from '@grotti/shared'

import { and, eq, lt, lte } from 'drizzle-orm'

import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { list, shopping } from '../db/schema.ts'
import { listSeen } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { NOTHING } from './changes.ts'
import { changingList } from './lists.ts'
import { logList } from './sight.ts'
import { summaryOf } from './summaries.ts'
import { afterWhatWasSeen } from './writes.ts'

const changingShopping = (
  call: SignedInCall,
  list_id: string,
  change: (at: string, shopped_at: string | null) => void,
): Written => {
  const run = ({ list: found }: SeenList): Change[] => {
    const { deps, viewer, now } = call
    const { db } = deps
    const by = authorOf(db, call)
    const made_at = afterWhatWasSeen(db, call, by)
    const at = now.toISOString()
    change(made_at, found.shopped_at)
    logList(db, list_id, { by: by.id, at, made_at })
    const summary = summaryOf(call, listSeen(db, viewer, list_id))
    const { seq } = summary

    return [
      {
        ...NOTHING,
        seq,
        at,
        by: asAuthor(by),
        kind: 'list',
        id: list_id,
        list_id,
        household_id: found.household_id,
        list: summary,
      },
    ]
  }

  return changingList(call, list_id, run, { isWorthTelling: false })
}

export const startShopping = (call: SignedInCall, { list_id }: { list_id: string }): Written =>
  changingShopping(call, list_id, (began_at, shopped_at) => {
    const { deps, viewer, acting_for } = call
    if (shopped_at === null || shopped_at < began_at) {
      deps.db.update(list).set({ shopped_at: began_at }).where(eq(list.id, list_id)).run()
    }
    if (acting_for !== null) return
    deps.db
      .insert(shopping)
      .values({ list_id, account_id: viewer.account.id, began_at })
      .onConflictDoUpdate({
        target: [shopping.list_id, shopping.account_id],
        set: { began_at },
        setWhere: lt(shopping.began_at, began_at),
      })
      .run()
  })

export const stopShopping = (call: SignedInCall, { list_id }: { list_id: string }): Written =>
  changingShopping(call, list_id, (at) => {
    if (call.acting_for !== null) return
    call.deps.db
      .delete(shopping)
      .where(
        and(
          eq(shopping.list_id, list_id),
          eq(shopping.account_id, call.viewer.account.id),
          lte(shopping.began_at, at),
        ),
      )
      .run()
  })
