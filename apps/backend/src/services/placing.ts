import type { Deed, ItemPart, Touch } from '@grotti/shared'

import { takeAway } from '@grotti/shared'
import { and, eq, ne, sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { need } from '../db/schema.ts'
import type { NeedOf } from './bought.ts'

import { item, itemPart, itemTick } from '../db/schema.ts'
import { newId } from '../tokens.ts'
import { leftOfThese } from './bought.ts'

export interface Wanted {
  key: string
  name: string
  name_key: string
  sent_thing_id: string | null
  thing_id: string | null
  amount: number | null
  unit: string | null
  label: string | null
}

export interface Place {
  id: string
  name_key: string
  thing_id: string | null
  is_there: boolean
  is_ticked: boolean
  is_empty: boolean
  is_needed_by_others: boolean
  is_new: boolean
}

export interface Placed {
  want: Wanted
  part: typeof itemPart.$inferSelect | undefined
}

export interface Group {
  place: Place
  needs: Placed[]
  needs_more: boolean
}

export const placesOn = (db: Database, list_id: string, set_id: string): Place[] =>
  db
    .select({
      id: item.id,
      name_key: item.name_key,
      thing_id: item.thing_id,
      is_there: sql`${item.removed_at} is null`.mapWith(Boolean),
      is_ticked: sql`exists (select 1 from ${itemTick} where ${itemTick.item_id} = ${item.id})`.mapWith(
        Boolean,
      ),
      is_empty: sql`${item.removed_at} is null and not exists (
        select 1 from ${itemPart} where ${itemPart.item_id} = ${item.id}
      )`.mapWith(Boolean),
      is_needed_by_others: sql`exists (
        select 1 from ${itemPart}
        where ${itemPart.item_id} = ${item.id} and ${itemPart.need_set_id} <> ${set_id}
      )`.mapWith(Boolean),
    })
    .from(item)
    .where(eq(item.list_id, list_id))
    .orderBy(item.added_at, item.id)
    .all()
    .map((one) => ({ ...one, is_new: false }))

type Like = Pick<Place, 'name_key' | 'thing_id'>

export const isSameThing = (one: Like, other: Like): boolean =>
  one.thing_id === null || other.thing_id === null
    ? one.name_key === other.name_key
    : one.thing_id === other.thing_id

const lookingUp = (places: readonly Place[]) => {
  const byThing = new Map<string, Place[]>()
  const byName = new Map<string, Place[]>()
  const push = (all: Map<string, Place[]>, key: string, place: Place) => {
    const found = all.get(key)
    if (found === undefined) all.set(key, [place])
    else found.push(place)
  }
  const add = (place: Place) => {
    if (place.thing_id !== null) push(byThing, place.thing_id, place)
    push(byName, place.name_key, place)
  }
  places.forEach(add)

  return {
    add,
    alike: (like: Like): Place[] =>
      [
        ...(like.thing_id === null ? [] : (byThing.get(like.thing_id) ?? [])),
        ...(byName.get(like.name_key) ?? []),
      ].filter((one) => isSameThing(one, like)),
    ofThing: ({ thing_id }: Like): Place[] => byThing.get(thing_id ?? '') ?? [],
  }
}

type NeedRow = typeof need.$inferSelect

export const isSameNeed = (want: Wanted, sent: NeedRow | undefined, place: Place | undefined): boolean => {
  const has_same_name = sent?.name_key === want.name_key
  if (sent !== undefined && has_same_name && sent.thing_id === want.sent_thing_id) return true
  if (want.sent_thing_id !== null && want.sent_thing_id === sent?.thing_id) return true

  return place === undefined
    ? sent !== undefined && isSameThing(want, sent)
    : isSameThing(want, place) || (has_same_name && place.thing_id === null)
}

const lasting: readonly Deed[] = ['commented', 'details', 'kept']

export const isLasting = ({ did }: Pick<Touch, 'did'>): boolean => lasting.includes(did)

type Amount = Pick<ItemPart, 'amount' | 'unit'>

export const isMore = ({ want: { amount, unit }, part }: { want: Amount; part?: Amount }): boolean => {
  if (part === undefined) return true
  if (amount === null) return false

  return (
    part.amount === null ||
    takeAway([{ amount, unit }], [{ amount: part.amount, unit: part.unit }], null).length > 0
  )
}

export const isChanged = ({ want, part }: Placed): boolean =>
  part === undefined || part.amount !== want.amount || part.unit !== want.unit || part.label !== want.label

export const forgetsUnknown = (needs: readonly Placed[]): boolean =>
  needs.some((one) => one.want.amount !== null && isMore(one))

const hasMore = (group: Pick<Group, 'needs'> | undefined): boolean => group?.needs.some(isMore) ?? false

interface Placing {
  db: Database
  set_id: string
  places: readonly Place[]
  bought: ReadonlySet<string>
}

const comingBack =
  ({ db, set_id, bought }: Placing) =>
  ({ id, thing_id }: Place, needs: readonly Placed[]): boolean => {
    if (needs.some(({ want, part }) => part === undefined && !bought.has(want.key))) return true
    if (!needs.some(isMore)) return false
    const others = db
      .select()
      .from(itemPart)
      .where(and(eq(itemPart.item_id, id), eq(itemPart.kind, 'need'), ne(itemPart.need_set_id, set_id)))
      .all()
    const own = needs.map(({ want: { key: need_key, amount, unit } }): NeedOf => {
      return { need_set_id: set_id, need_key, amount, unit }
    })
    const forgets = forgetsUnknown(needs)

    return leftOfThese(db, [...others, ...own], thing_id, (one) => !forgets || one.amount !== null).some(
      (left) => left.length > 0,
    )
  }

export const placed = (
  placing: Placing,
  all: readonly Placed[],
): { groups: Group[]; joined: ReadonlySet<string> } => {
  const { places, bought } = placing
  const { add, alike, ofThing } = lookingUp(places)
  const comesBack = comingBack(placing)
  const groups = new Map<string, Pick<Group, 'place' | 'needs'>>()
  const put = (place: Place, needs: readonly Placed[]) => {
    const group = groups.get(place.id) ?? { place, needs: [] }
    groups.set(place.id, { place, needs: [...group.needs, ...needs] })
  }
  const move = (from: Place, to: Place, needs: readonly Placed[]) => {
    groups.delete(from.id)
    put(
      to,
      needs.map(({ want }) => ({ want, part: undefined })),
    )
  }

  const stays = Map.groupBy(all, ({ part }) => part?.item_id)
  for (const place of places) {
    const needs = stays.get(place.id)
    if (needs !== undefined) put(place, needs)
  }

  const placeFor = ({ want }: Placed): Place => {
    const found = alike(want)
    const place =
      found.find(({ is_there }) => is_there) ??
      found.findLast(({ id, is_needed_by_others }) => is_needed_by_others || groups.has(id)) ??
      (bought.has(want.key) ? found.at(-1) : undefined)
    if (place !== undefined) return place
    const { name_key, thing_id } = want
    const about = { is_there: true, is_ticked: false, is_empty: false, is_needed_by_others: false }
    const made = { id: newId(), name_key, thing_id, is_new: true, ...about }
    add(made)

    return made
  }
  for (const [place, needs] of Map.groupBy(stays.get(undefined) ?? [], placeFor)) put(place, needs)

  for (const { place, needs } of groups.values()) {
    const instead = place.is_there ? undefined : alike(place).find(({ is_there }) => is_there)
    if (instead !== undefined && (comesBack(place, needs) || hasMore(groups.get(instead.id)))) {
      move(place, instead, needs)
    }
  }

  const isToFind = (place: Place): boolean => {
    const group = groups.get(place.id)
    if (place.is_there) return !place.is_ticked || hasMore(group)

    return group !== undefined && comesBack(place, group.needs)
  }
  const joined = new Set<string>()
  for (const { place, needs } of groups.values()) {
    const same = isToFind(place) ? ofThing(place).find(isToFind) : undefined
    if (same === undefined || same.id === place.id) continue
    move(place, same, needs)
    joined.add(place.id)
  }

  return {
    groups: [...groups.values()].map(({ place, needs }) => ({
      place,
      needs,
      needs_more: place.is_there ? needs.some(isMore) : comesBack(place, needs),
    })),
    joined,
  }
}
