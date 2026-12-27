import type { Item, StockLevel, Suggestion, Thing } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { addUp, hasRight, nameKey } from '@grotti/shared'
import { and, asc, eq, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenList } from './access.ts'
import type { Reading } from './summaries.ts'

import { bought, thing } from '../db/schema.ts'
import { householdsSeen, listSeen } from './access.ts'
import { itemsOn } from './items.ts'
import { readThings } from './things.ts'

const MOST = 20

const DAY = 24 * 60 * 60 * 1000

interface Candidate {
  names: string[]
  name: string
  thing_id: string | null
  days: string[]
  item: Item | null
  thing: Thing | null
}

const boughtBefore = (db: Database, { list, seen_as }: SeenList) => {
  if (seen_as === 'guest') return []
  const { household_id, made_by } = list
  const whose =
    household_id === null
      ? and(isNull(bought.household_id), eq(bought.account_id, made_by ?? ''))
      : eq(bought.household_id, household_id)

  return db.select().from(bought).where(whose).orderBy(asc(bought.at)).all()
}

const thingsSeen = (db: Database, viewer: Viewer, { list: { household_id }, seen_as }: SeenList): Thing[] => {
  const isSeen =
    seen_as !== 'guest' &&
    hasRight(viewer.rights, 'pantry:read') &&
    householdsSeen(db, viewer).some(({ household }) => household.id === household_id)
  if (!isSeen || household_id === null) return []
  const ids = db
    .select({ id: thing.id })
    .from(thing)
    .where(and(eq(thing.household_id, household_id), isNull(thing.removed_at)))
    .all()

  return readThings(
    db,
    ids.map(({ id }) => id),
  )
}

const candidatesFrom = (
  items: readonly Item[],
  things: readonly Thing[],
  history: ReturnType<typeof boughtBefore>,
): Candidate[] => {
  const found = new Map<string, Candidate>()
  const keys = new Map<string, string>()

  const put = (name: string, thing_id: string | null, more: (before: Candidate) => Partial<Candidate>) => {
    const name_key = nameKey(name)
    const key = (thing_id === null ? undefined : keys.get(thing_id)) ?? keys.get(name_key) ?? name_key
    const before = found.get(key) ?? { name, names: [], thing_id, days: [], item: null, thing: null }
    const after = { ...before, thing_id: before.thing_id ?? thing_id, ...more(before) }
    found.set(key, { ...after, names: [...new Set([...after.names, name_key])] })
    keys.set(name_key, key)
    if (thing_id !== null) keys.set(thing_id, key)
  }

  for (const one of things) {
    put(one.name, one.id, () => ({ thing: one, names: one.other_names.map(nameKey) }))
    for (const other of one.other_names) {
      keys.set(nameKey(other), keys.get(nameKey(other)) ?? keys.get(one.id) ?? one.id)
    }
  }
  for (const item of items) put(item.name, item.thing_id, () => ({ item, name: item.name }))
  for (const { name, thing_id, at } of history) {
    put(name, thing_id, ({ days }) => ({ days: [...new Set([...days, at.slice(0, 10)])] }))
  }

  return [...found.values()]
}

const everyDays = (days: readonly string[]): number | null => {
  const times = days.map((day) => Date.parse(day))
  if (times.length < 2) return null

  return Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / DAY / (times.length - 1)))
}

const levels: readonly StockLevel[] = ['plenty', 'some', 'not_counted', 'out']

const atHome = (found: Thing | null): Pick<Suggestion, 'level' | 'at_home'> =>
  found === null
    ? { level: null, at_home: [] }
    : {
        level: levels.find((level) => found.stock.some((one) => one.level === level)) ?? 'not_counted',
        at_home: addUp(
          found.stock.flatMap(({ amounts }) => amounts),
          found.grams_per_dl,
        ),
      }

const matchOf = ({ names }: Candidate, wanted: string): number => {
  if (names.some((name) => name.startsWith(wanted))) return 2

  return names.some((name) => name.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(wanted))) ? 1 : 0
}

export const suggestThings = (
  { deps: { db }, viewer }: Reading,
  { list_id, q = '' }: ReadInputOf<'suggest_things'>,
): { suggestions: Suggestion[] } => {
  const seen = listSeen(db, viewer, list_id)
  const all = candidatesFrom(
    itemsOn(db, list_id, viewer.account),
    thingsSeen(db, viewer, seen),
    boughtBefore(db, seen),
  )
  const wanted = nameKey(q)
  const fitting =
    wanted === ''
      ? all.filter(({ item, days }) => item === null && days.length > 0)
      : all.filter((one) => matchOf(one, wanted) > 0)

  return {
    suggestions: fitting
      .toSorted(
        (one, other) =>
          matchOf(other, wanted) - matchOf(one, wanted) ||
          other.days.length - one.days.length ||
          one.name.localeCompare(other.name, 'sv'),
      )
      .slice(0, MOST)
      .map(({ name, thing_id, item, days, thing: known }) => ({
        name,
        thing_id,
        item_id: item?.id ?? null,
        on_list: item?.total ?? [],
        bought_every_days: everyDays(days),
        ...atHome(known),
      })),
  }
}
