import type { Item, StockLevel, Suggestion, Thing } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { addUp, hasRight, isSameName, nameHere, nameKey } from '@grotti/shared'
import { and, asc, eq, inArray, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenList } from './access.ts'
import type { Reading } from './summaries.ts'

import { bought, thing, thingName } from '../db/schema.ts'
import { householdsSeen, itemFor, listSeen, listsSeen } from './access.ts'
import { goodsForList } from './ica-goods.ts'
import { itemsOn, nameOn } from './items.ts'
import { howWell } from './matching.ts'
import { groupBy } from './saved.ts'
import { readThings } from './things.ts'

const MOST = 20

const DAY = 24 * 60 * 60 * 1000

interface Candidate {
  names: string[]
  name: string
  thing_id: string | null
  thing_name: string | null
  days: string[]
  item: Item | null
  is_known: boolean
}

interface Named {
  id: string
  name: string
  name_here: string
  other_names: string[]
}

const householdSeen = (
  db: Database,
  viewer: Viewer,
  { list: { household_id }, seen_as }: SeenList,
): string | null =>
  seen_as !== 'guest' && householdsSeen(db, viewer).some(({ household }) => household.id === household_id)
    ? household_id
    : null

const boughtBefore = (db: Database, viewer: Viewer, seen: SeenList) => {
  const { household_id, made_by } = seen.list
  if (seen.seen_as === 'guest') return []
  const { connection } = viewer
  const seesAll = connection === null || connection.every_list || householdSeen(db, viewer, seen) !== null
  const lists = listsSeen(db, viewer).map(({ list: { id } }) => id)
  const whose =
    household_id === null
      ? and(isNull(bought.household_id), eq(bought.account_id, made_by ?? ''))
      : eq(bought.household_id, household_id)

  return db
    .select()
    .from(bought)
    .where(and(whose, seesAll ? undefined : inArray(bought.list_id, lists)))
    .orderBy(asc(bought.at))
    .all()
}

const thingsIn = (db: Database, list: SeenList['list'], household_id: string | null): Named[] => {
  if (household_id === null) return []
  const isThere = and(eq(thing.household_id, household_id), isNull(thing.removed_at))
  const things = db.select().from(thing).where(isThere).orderBy(thing.id).all()
  const others = db
    .select({ id: thingName.thing_id, name: thingName.name })
    .from(thingName)
    .innerJoin(thing, eq(thing.id, thingName.thing_id))
    .where(isThere)
    .orderBy(thingName.position)
    .all()
  const othersOf = groupBy(others, ({ id }) => id)

  return things.map((one) => {
    const { id, name } = one
    const other_names = (othersOf.get(id) ?? []).map((other) => other.name)

    return { id, name, other_names, name_here: nameOn(list, name, { ...one, other_names }) }
  })
}

const candidatesFrom = (
  items: readonly Item[],
  things: readonly Named[],
  history: ReturnType<typeof boughtBefore>,
): Candidate[] => {
  const found = new Map<string, Candidate>()
  const keys = new Map<string, string>()

  const candidateFor = (name: string, thing_id: string | null): Candidate => {
    const name_key = nameKey(name)
    const key = (thing_id === null ? undefined : keys.get(thing_id)) ?? keys.get(name_key) ?? name_key
    const candidate = found.get(key) ?? {
      name,
      names: [],
      thing_id,
      thing_name: null,
      days: [],
      item: null,
      is_known: false,
    }
    found.set(key, candidate)
    keys.set(name_key, keys.get(name_key) ?? key)
    if (thing_id !== null) keys.set(thing_id, key)
    if (!candidate.names.includes(name_key)) candidate.names.push(name_key)

    return candidate
  }

  for (const { id, name, name_here } of things) {
    keys.set(id, id)
    const candidate = candidateFor(name, id)
    candidate.is_known = true
    candidate.name = name_here
    candidate.thing_name = name
  }
  for (const { id, other_names } of things) {
    for (const name of other_names) candidateFor(name, id)
  }
  for (const item of items) {
    const candidate = candidateFor(item.name, item.thing_id)
    candidate.item = item
    candidate.name = nameHere(item)
  }
  for (const { name, thing_id, at } of history) {
    const { days } = candidateFor(name, thing_id)
    const day = at.slice(0, 10)
    if (days.at(-1) !== day) days.push(day)
  }

  return [...found.values()]
}

const everyDays = (days: readonly string[]): number | null => {
  const times = days.map((day) => Date.parse(day))
  if (times.length < 2) return null

  return Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / DAY / (times.length - 1)))
}

const levels: readonly StockLevel[] = ['plenty', 'some', 'not_counted', 'out']

const atHome = (found: Thing | undefined): Pick<Suggestion, 'level' | 'at_home'> =>
  found === undefined
    ? { level: null, at_home: [] }
    : {
        level: levels.find((level) => found.stock.some((one) => one.level === level)) ?? 'not_counted',
        at_home: addUp(
          found.stock.flatMap(({ amounts }) => amounts),
          found.grams_per_dl,
        ),
      }

const matchOf = ({ names }: Candidate, wanted: string): number => howWell(names, wanted)

const goodsFor = (
  db: Database,
  { list }: SeenList,
  known: readonly Candidate[],
  wanted: string,
): Suggestion[] => {
  const names = new Set(known.flatMap((one) => one.names))

  return goodsForList(db, list, wanted, MOST)
    .filter((name) => !names.has(nameKey(name)))
    .map((name) => ({
      name,
      thing_id: null,
      item_id: null,
      on_list: [],
      bought_every_days: null,
      level: null,
      at_home: [],
      is_from_ica: true,
    }))
}

export const suggestThings = (
  { deps: { db }, viewer }: Reading,
  { list_id, q = '' }: ReadInputOf<'suggest_things'>,
): { suggestions: Suggestion[] } => {
  const seen = listSeen(db, viewer, list_id)
  const pantry_of = hasRight(viewer.rights, 'pantry:read') ? householdSeen(db, viewer, seen) : null
  const all = candidatesFrom(
    itemsOn(db, list_id, viewer.account).map((one) => itemFor(viewer, seen, one)),
    thingsIn(db, seen.list, pantry_of),
    boughtBefore(db, viewer, seen),
  )
  const wanted = nameKey(q)
  const fitting = (
    wanted === ''
      ? all.filter(({ item, days }) => item === null && days.length > 0)
      : all.filter((one) => matchOf(one, wanted) > 0)
  )
    .toSorted(
      (one, other) =>
        matchOf(other, wanted) - matchOf(one, wanted) ||
        other.days.length - one.days.length ||
        one.name.localeCompare(other.name, 'sv'),
    )
    .slice(0, MOST)
  const known = readThings(
    db,
    fitting.flatMap(({ is_known, thing_id }) => (is_known && thing_id !== null ? [thing_id] : [])),
  )

  const own = fitting.map(({ name, thing_id, thing_name, item, days, is_known }) => ({
    name,
    thing_id: is_known ? thing_id : null,
    ...(thing_name === null || isSameName(thing_name, name) ? {} : { thing_name }),
    item_id: item?.id ?? null,
    on_list: item?.total ?? [],
    bought_every_days: everyDays(days),
    ...atHome(known.find(({ id }) => id === thing_id)),
  }))

  return { suggestions: [...own, ...goodsFor(db, seen, all, wanted)].slice(0, MOST) }
}
