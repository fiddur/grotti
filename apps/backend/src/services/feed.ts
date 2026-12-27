import type { Change, Changes } from '@grotti/shared'

import { hasRight } from '@grotti/shared'
import { and, asc, eq, gt, inArray, isNull, max, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenList } from './access.ts'
import type { Reading } from './summaries.ts'

import { author, change } from '../db/schema.ts'
import { householdsSeen, listsSeen } from './access.ts'
import { asAuthor } from './authors.ts'
import { lastSeq, NOTHING, oldestSeq } from './changes.ts'
import { getHousehold } from './households.ts'
import { readItems } from './items.ts'
import { noticesNow } from './notices.ts'
import { summaryOf } from './summaries.ts'
import { readThings } from './things.ts'

const MOST_AT_ONCE = 500

interface InSight {
  lists: Map<string, SeenList>
  things_in: string[]
  households: string[]
}

const inSightOf = (db: Database, viewer: Viewer): InSight => {
  const households = householdsSeen(db, viewer).map(({ household: { id } }) => id)
  const seesPantry = hasRight(viewer.rights, 'pantry:read')

  return {
    lists: new Map(
      hasRight(viewer.rights, 'lists:read') ? listsSeen(db, viewer).map((seen) => [seen.list.id, seen]) : [],
    ),
    things_in: seesPantry ? households : [],
    households: seesPantry || hasRight(viewer.rights, 'households:write') ? households : [],
  }
}

const ownRows = ({ account, connection, rights }: Viewer) => {
  const isOwnApp = connection === null || connection.kind === 'phone'
  const forLists = isOwnApp || connection.every_list
  const forHouseholds = isOwnApp || connection.every_household
  const isFor = (everything: boolean) =>
    everything || connection === null ? isNull(change.connection_id) : eq(change.connection_id, connection.id)
  const seesHouseholds = hasRight(rights, 'pantry:read') || hasRight(rights, 'households:write')

  return and(
    eq(change.account_id, account.id),
    or(
      and(eq(change.kind, 'notice'), isNull(change.connection_id)),
      hasRight(rights, 'lists:read')
        ? and(inArray(change.kind, ['list_added', 'list_gone']), isFor(forLists))
        : undefined,
      seesHouseholds
        ? and(inArray(change.kind, ['household_added', 'household_gone']), isFor(forHouseholds))
        : undefined,
    ),
  )
}

const latestAfter = (db: Database, viewer: Viewer, sight: InSight, after: number, limit: number) => {
  const latest = db
    .select({ seq: max(change.seq).as('latest_seq') })
    .from(change)
    .where(
      and(
        gt(change.seq, after),
        or(
          and(inArray(change.kind, ['item', 'list']), inArray(change.list_id, [...sight.lists.keys()])),
          and(eq(change.kind, 'thing'), inArray(change.household_id, sight.things_in)),
          and(eq(change.kind, 'household'), inArray(change.household_id, sight.households)),
          ownRows(viewer),
        ),
      ),
    )
    .groupBy(change.kind, change.object_id)
    .orderBy(asc(max(change.seq)))
    .limit(limit)
    .as('latest')

  return db
    .select({ change, author })
    .from(change)
    .innerJoin(latest, eq(latest.seq, change.seq))
    .leftJoin(author, eq(author.id, change.by))
    .orderBy(asc(change.seq))
    .all()
}

type Row = ReturnType<typeof latestAfter>[number]

const byId = <One extends { id: string }>(all: readonly One[]) => new Map(all.map((one) => [one.id, one]))

const showing = (call: Reading, sight: InSight, rows: readonly Row[]) => {
  const { deps, viewer } = call
  const { db } = deps
  const idsOf = (kind: Change['kind']) =>
    rows.filter((row) => row.change.kind === kind).map((row) => row.change.object_id)
  const items = byId(readItems(db, idsOf('item'), viewer.account))
  const things = byId(readThings(db, idsOf('thing')))
  const notices = noticesNow(db, viewer, idsOf('notice'))
  const addedAt = (kind: Change['kind'], id: string | null): number =>
    rows.find((row) => row.change.kind === kind && row.change.object_id === id)?.change.seq ?? 0
  const isReadAnyway = ({ seq, kind, list_id, household_id }: Row['change']): boolean =>
    kind === 'thing' || kind === 'household'
      ? addedAt('household_added', household_id) > seq
      : (kind === 'item' || kind === 'list') && addedAt('list_added', list_id) > seq

  const inFull = (kind: Change['kind'], id: string): Partial<Change> | undefined => {
    const list = sight.lists.get(id)
    switch (kind) {
      case 'list':
        return list && { list: summaryOf(call, list) }
      case 'household':
        return { household: getHousehold(db, viewer, id) }
      case 'list_added':
        return list && {}
      case 'household_added':
        return sight.households.includes(id) ? {} : undefined
      default:
        return {}
    }
  }

  const contentOf = ({ kind, object_id: id }: Row['change']): Partial<Change> | undefined => {
    if (kind !== 'item' && kind !== 'thing' && kind !== 'notice') return inFull(kind, id)
    const found = { item: items.get(id), thing: things.get(id), notice: notices.get(id) }[kind]

    return found === undefined ? undefined : { [kind]: found }
  }

  return (row: Row): Change[] => {
    const content = isReadAnyway(row.change) ? undefined : contentOf(row.change)
    if (content === undefined) return []
    const { seq, at, kind, object_id: id, list_id, household_id } = row.change
    const isAsGuest = list_id !== null && sight.lists.get(list_id)?.seen_as === 'guest'

    return [
      {
        ...NOTHING,
        seq,
        at,
        by: row.author === null ? null : asAuthor(row.author),
        kind,
        id,
        list_id,
        household_id: isAsGuest ? null : household_id,
        ...content,
      },
    ]
  }
}

export const changesAfter = (call: Reading, after: number, limit = MOST_AT_ONCE): Changes => {
  const { deps, viewer } = call
  const { db } = deps
  const last = lastSeq(db)
  if (after > last || after < oldestSeq(db) - 1) {
    return { changes: [], seen: last, more: false, start_over: true }
  }

  const sight = inSightOf(db, viewer)
  const rows = latestAfter(db, viewer, sight, after, limit + 1)
  const page = rows.slice(0, limit)
  const more = rows.length > limit

  return {
    changes: page.flatMap(showing(call, sight, page)),
    seen: more ? (page.at(-1)?.change.seq ?? last) : last,
    more,
    start_over: false,
  }
}
