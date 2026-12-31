import type { Change, ListSummary, ShoppingList, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { hasRight, labelWith, nameHere, sectionWith } from '@grotti/shared'
import { and, desc, eq, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenList } from './access.ts'
import type { Doing } from './sight.ts'
import type { Reading } from './summaries.ts'

import { change, connectionList, item, itemLabel, list, listGuest, notice } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import {
  deletedLists,
  householdForLists,
  itemFor,
  listManaged,
  listSeen,
  listSeenOrDeleted,
  listsSeen,
  listToRestore,
} from './access.ts'
import { authorOf } from './authors.ts'
import { lastSeq, logChange, NOTHING, writtenOf } from './changes.ts'
import { labelsIn, sectionsOf, stopLinksForMany } from './households.ts'
import { itemsOn, saveLabels } from './items.ts'
import { dropNotices, giveNotice } from './notices.ts'
import { peopleOn } from './people.ts'
import { changingSight, logList, tellListIsNew } from './sight.ts'
import { summaryOf } from './summaries.ts'
import { sectionOfThing, thingNamed } from './things.ts'

const oldestFirst = ({ list: one }: SeenList, { list: other }: SeenList): number =>
  one.created_at.localeCompare(other.created_at) || one.name.localeCompare(other.name, 'sv')

export const listLists = (
  call: Reading,
  { household_id, deleted = false }: ReadInputOf<'list_lists'>,
): { lists: ListSummary[] } => {
  const { db } = call.deps
  const found = deleted ? deletedLists(db, call.viewer) : listsSeen(db, call.viewer)

  return {
    lists: found
      .toSorted(oldestFirst)
      .map((seen) => summaryOf(call, seen))
      .filter((summary) => household_id === undefined || summary.household_id === household_id),
  }
}

export const getList = (call: Reading, list_id: string): ShoppingList => {
  const { db } = call.deps
  const seen = listSeen(db, call.viewer, list_id)
  const { household_id } = seen.list

  return {
    list: summaryOf(call, seen),
    sections: household_id === null ? [] : sectionsOf(db, household_id),
    labels: household_id === null ? [] : labelsIn(db, household_id),
    items: itemsOn(db, list_id, call.viewer.account).map((one) => itemFor(call.viewer, seen, one)),
    seen: lastSeq(db),
  }
}

const everyoneOn = (db: Database, found: SeenList['list']): string[] =>
  peopleOn(db, found).map(({ id }) => id)

export const createList = (
  call: Reading,
  { name, household_id }: ReadInputOf<'create_list'>,
  doing: Doing,
): ShoppingList => {
  const { deps, viewer } = call
  const { db } = deps
  const { connection } = viewer
  const row = {
    id: newId(),
    seq: 0,
    name,
    sort: 'store' as const,
    lang: 'as_written' as const,
    household_id: household_id === null ? null : householdForLists(db, viewer, household_id),
    made_by: viewer.account.id,
    created_at: doing.at,
    deleted_at: null,
    deleted_by: null,
    shopped_at: null,
  }
  changingSight(db, everyoneOn(db, row), doing, () => {
    db.insert(list).values(row).run()
    if (connection !== null && !connection.every_list) {
      db.insert(connectionList).values({ connection_id: connection.id, list_id: row.id }).run()
    }
    logList(db, row.id, doing)
  })

  return getList(
    {
      ...call,
      viewer: {
        ...viewer,
        connection: connection && { ...connection, lists: [...connection.lists, row.id] },
      },
    },
    row.id,
  )
}

const changingNames = (
  db: Database,
  { id: list_id, household_id }: SeenList['list'],
  { by, at }: Doing,
  rename: () => void,
): void => {
  const before = new Map(itemsOn(db, list_id, null).map((one) => [one.id, nameHere(one)]))
  rename()
  for (const one of itemsOn(db, list_id, null)) {
    if (before.get(one.id) !== nameHere(one)) {
      const about = { object_id: one.id, list_id, household_id }
      const seq = logChange(db, { at, made_at: at, by, kind: 'item', ...about })
      db.update(item).set({ seq }).where(eq(item.id, one.id)).run()
    }
  }
}

export const updateList = (
  call: Reading,
  { list_id, name, sort, lang }: ReadInputOf<'update_list'>,
  doing: Doing,
): ListSummary => {
  const { db } = call.deps
  const { list: before } = listSeen(db, call.viewer, list_id)
  if (name !== undefined || sort !== undefined || lang !== undefined) {
    const save = () => db.update(list).set({ name, sort, lang }).where(eq(list.id, list_id)).run()
    if (lang === undefined || lang === before.lang) save()
    else changingNames(db, before, doing, save)
    logList(db, list_id, doing)
  }

  return summaryOf(call, listSeen(db, call.viewer, list_id))
}

const moveItems = (
  db: Database,
  { id: list_id, household_id: from }: SeenList['list'],
  household_id: string | null,
  { by, at }: Doing,
): void => {
  const earlier = from === null ? [] : sectionsOf(db, from)
  const sections = household_id === null ? [] : sectionsOf(db, household_id)
  const sectionLike = (id: string | null): string | null => {
    const name = earlier.find((one) => one.id === id)?.name

    return name === undefined ? null : (sectionWith(sections, name)?.id ?? null)
  }

  const labels = household_id === null ? [] : labelsIn(db, household_id)
  const labelLike = new Map(
    (from === null ? [] : labelsIn(db, from)).map(({ id, name }) => [id, labelWith(labels, name)?.id]),
  )

  for (const { id, name, thing_id, section_id } of db
    .select()
    .from(item)
    .where(eq(item.list_id, list_id))
    .all()) {
    const known = household_id === null ? null : thingNamed(db, household_id, name)
    const usual = household_id === null || known === null ? null : sectionOfThing(db, household_id, known)
    const moved = { thing_id: known, section_id: sectionLike(section_id) ?? usual }
    const marked = db.select().from(itemLabel).where(eq(itemLabel.item_id, id)).all()
    if (moved.thing_id !== thing_id || moved.section_id !== section_id || marked.length > 0) {
      const about = { object_id: id, list_id, household_id }
      const seq = logChange(db, { at, made_at: at, by, kind: 'item', ...about })
      db.update(item)
        .set({ ...moved, seq })
        .where(eq(item.id, id))
        .run()
      saveLabels(db, id, [...new Set(marked.flatMap(({ label_id }) => labelLike.get(label_id) ?? []))])
    }
  }
}

export const setListHousehold = (
  call: Reading,
  { list_id, household_id }: ReadInputOf<'set_list_household'>,
  doing: Doing,
): ShoppingList => {
  const { deps, viewer } = call
  const { db } = deps
  const { list: before } = listManaged(db, viewer, list_id)
  if (household_id !== before.household_id) {
    const after = {
      household_id: household_id === null ? null : householdForLists(db, viewer, household_id),
      made_by: viewer.account.id,
    }
    changingSight(db, [...everyoneOn(db, before), ...everyoneOn(db, { ...before, ...after })], doing, () => {
      moveItems(db, before, household_id, doing)
      db.update(list).set(after).where(eq(list.id, list_id)).run()
      logList(db, list_id, doing)
    })
    tellListIsNew(db, { list_id, accounts: everyoneOn(db, { ...before, ...after }) }, doing)
  }

  return getList(call, list_id)
}

export const deleteList = (call: Reading, list_id: string, doing: Doing): { done: true } => {
  const { deps, viewer, now } = call
  const { db } = deps
  const { list: found } = listManaged(db, viewer, list_id)
  changingSight(db, everyoneOn(db, found), doing, () =>
    db
      .update(list)
      .set({ deleted_at: now.toISOString(), deleted_by: viewer.account.id })
      .where(eq(list.id, list_id))
      .run(),
  )

  return { done: true }
}

export const restoreList = (call: Reading, list_id: string, doing: Doing): ShoppingList => {
  const { db } = call.deps
  const { list: found } = listToRestore(db, call.viewer, list_id)
  if (found.deleted_at !== null) {
    changingSight(db, everyoneOn(db, found), doing, () => {
      db.update(list).set({ deleted_at: null, deleted_by: null }).where(eq(list.id, list_id)).run()
      logList(db, list_id, doing)
    })
    dropNotices(db, { deleted_list_id: list_id }, doing)
  }

  return getList(call, list_id)
}

const takeGuestOff = (db: Database, list_id: string, account_id: string, doing: Doing): void => {
  changingSight(db, [account_id], doing, () =>
    db
      .delete(listGuest)
      .where(and(eq(listGuest.list_id, list_id), eq(listGuest.account_id, account_id)))
      .run(),
  )
  logList(db, list_id, doing)
}

export const removeGuest = (
  call: Reading,
  { list_id, account_id }: ReadInputOf<'remove_guest'>,
  doing: Doing,
): ListSummary => {
  const { db } = call.deps
  const seen = listManaged(db, call.viewer, list_id)
  const guest = db
    .select()
    .from(listGuest)
    .where(and(eq(listGuest.list_id, list_id), eq(listGuest.account_id, account_id)))
    .get()
  if (guest === undefined) throw refused('not_found')
  if (seen.seen_as === 'guest' && account_id === call.viewer.account.id) {
    throw refused('conflict', 'To take yourself off the list, use leave_list')
  }
  takeGuestOff(db, list_id, account_id, doing)
  if (seen.list.household_id !== null) stopLinksForMany(db, seen.list.household_id)

  return summaryOf(call, listSeen(db, call.viewer, list_id))
}

export const leaveList = (call: Reading, list_id: string, doing: Doing): { done: true } => {
  const { db } = call.deps
  const { seen_as } = listSeen(db, call.viewer, list_id)
  if (seen_as !== 'guest') {
    throw refused(
      'conflict',
      'Only a guest can leave a list. The household sees its lists as long as it has them',
    )
  }
  takeGuestOff(db, list_id, call.viewer.account.id, doing)

  return { done: true }
}

const isTold = (db: Database, account_id: string, list_id: string, by: string): boolean =>
  db
    .select()
    .from(notice)
    .where(
      and(
        eq(notice.account_id, account_id),
        eq(notice.kind, 'deleted_list_changed'),
        eq(notice.list_id, list_id),
        eq(notice.by, by),
        isNull(notice.dismissed_at),
      ),
    )
    .get() !== undefined

const tellWhoDeleted = (call: SignedInCall, { id, name, deleted_by }: SeenList['list']): void => {
  const { db } = call.deps
  if (deleted_by === null || deleted_by === call.viewer.account.id) return
  const theirs = deletedLists(db, { account: { id: deleted_by }, connection: null })
  if (!theirs.some(({ list: found }) => found.id === id)) return
  const by = authorOf(db, call).id
  if (isTold(db, deleted_by, id, by)) return
  giveNotice(
    db,
    { account_id: deleted_by, kind: 'deleted_list_changed', name, list_id: id },
    { by, at: call.now.toISOString() },
  )
}

const goneFor = ({ deps: { db }, viewer, now }: SignedInCall, list_id: string): Change => {
  const last = db
    .select({ seq: change.seq })
    .from(change)
    .where(
      and(
        eq(change.object_id, list_id),
        eq(change.kind, 'list_gone'),
        eq(change.account_id, viewer.account.id),
      ),
    )
    .orderBy(desc(change.seq))
    .limit(1)
    .get()

  return {
    seq: last?.seq ?? lastSeq(db),
    at: now.toISOString(),
    by: null,
    kind: 'list_gone',
    id: list_id,
    list_id,
    household_id: null,
    ...NOTHING,
  }
}

const shownIn = (viewer: Viewer, seen: SeenList, one: Change): Change => ({
  ...one,
  household_id: seen.seen_as === 'guest' ? null : one.household_id,
  item: one.item !== null && hasRight(viewer.rights, 'lists:read') ? itemFor(viewer, seen, one.item) : null,
})

export const changingList = (
  call: SignedInCall,
  list_id: string,
  run: (seen: SeenList) => Change[],
  {
    whenDeleted = () => [],
    isWorthTelling = true,
  }: { whenDeleted?: (seen: SeenList) => Change[]; isWorthTelling?: boolean } = {},
): Written => {
  const { deps, viewer, made } = call
  const { db } = deps
  const seen = listSeenOrDeleted(db, viewer, list_id)
  if (seen.list.deleted_at === null) {
    return writtenOf(run(seen).map((one) => shownIn(viewer, seen, one)))
  }
  if (made.seen === 'everything') throw refused('deleted', 'The list has been deleted')
  if (isWorthTelling) tellWhoDeleted(call, seen.list)

  return writtenOf([...whenDeleted(seen).map((one) => shownIn(viewer, seen, one)), goneFor(call, list_id)])
}
