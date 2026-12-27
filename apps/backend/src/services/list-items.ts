import type { Change, Item, ItemDeed, NewItem, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { isSamePerson, nameKey } from '@grotti/shared'
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { item, itemAlias, list, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { mustHave, pantrySeen } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { noteBought, settleNeeds } from './bought.ts'
import { lastSeq, NOTHING, writtenOf } from './changes.ts'
import { itemIdsNamed, readItems } from './items.ts'
import { changingList } from './lists.ts'
import { readThings, sectionOfThing, thingIdOf, thingNamed } from './things.ts'
import { changeThing, writeItem } from './writes.ts'

export const listOfItem = (db: Database, item_id: string): string => {
  const [alias] = db.select({ id: itemAlias.item_id }).from(itemAlias).where(eq(itemAlias.id, item_id)).all()
  const found = db
    .select({ list_id: item.list_id })
    .from(item)
    .where(eq(item.id, alias?.id ?? item_id))
    .get()
  if (found === undefined) throw refused('not_found')

  return found.list_id
}

const usualSection = (db: Database, household_id: string, name: string): string | null =>
  db
    .select({ section_id: item.section_id })
    .from(item)
    .innerJoin(list, eq(list.id, item.list_id))
    .where(
      and(eq(list.household_id, household_id), eq(item.name_key, nameKey(name)), isNotNull(item.section_id)),
    )
    .orderBy(desc(item.seq))
    .limit(1)
    .get()?.section_id ?? null

const knownFor = (db: Database, household_id: string | null, { name, thing_id, section_id }: NewItem) => {
  if (household_id === null) return { thing_id: thing_id ?? null, section_id: section_id ?? null }
  const id = thing_id ?? thingNamed(db, household_id, name)

  return {
    thing_id: id,
    section_id:
      section_id ??
      (id === null ? null : sectionOfThing(db, household_id, id)) ??
      usualSection(db, household_id, name),
  }
}

const addItem = (call: SignedInCall, { list: into }: SeenList, wanted: NewItem): Change => {
  const { db } = call.deps
  const { id = newId(), name, amount = null, unit = null } = wanted
  const { recipe_name = null, recipe_url = null, recipe_private = false } = wanted
  const part = {
    id: newId(),
    kind: recipe_name === null && recipe_url === null ? ('added' as const) : ('recipe' as const),
    amount,
    unit: amount === null ? null : unit,
    label: recipe_name,
    url: recipe_url,
  }

  return writeItem(
    db,
    call,
    into,
    { deed: { did: 'added', id, name, ...knownFor(db, into.household_id, wanted), part } },
    new Map([[part.id, { url_private: recipe_private }]]),
  )
}

export const addItems = (call: SignedInCall, { list_id, items }: ReadInputOf<'add_items'>): Written =>
  changingList(call, list_id, (seen) => items.map((one) => addItem(call, seen, one)))

export const changeItem = (
  call: SignedInCall,
  { list_id, item_id }: { list_id: string; item_id: string },
  deed: ItemDeed,
): Written =>
  changingList(call, list_id, (seen) => [writeItem(call.deps.db, call, seen.list, { item_id, deed })])

export const updateItem = (
  call: SignedInCall,
  { name, section_id, ...which }: ReadInputOf<'update_item'>,
): Written => {
  if (name === undefined && section_id === undefined) {
    throw refused('bad_request', 'Give a name or a section_id')
  }

  return changeItem(call, which, {
    did: 'details',
    name,
    section_id: section_id === '' ? null : section_id,
  })
}

export const setItemAmount = (
  call: SignedInCall,
  { amount, unit, ...which }: ReadInputOf<'set_item_amount'>,
): Written =>
  changeItem(call, which, {
    did: 'amount',
    part_id: newId(),
    amount,
    unit: amount === null ? null : unit,
  })

const takeOff = (
  call: SignedInCall,
  from: SeenList['list'],
  item_id: string,
  did: 'removed' | 'cleared',
): Change => {
  const { db } = call.deps
  const [before] = readItems(db, itemIdsNamed(db, from.id, item_id), null)
  const change = writeItem(db, call, from, { item_id, deed: { did } })
  if (before !== undefined && before.removed === null && change.item?.removed) {
    if (before.ticks.length > 0) noteBought(db, call, from, before, { settles_needs: true })
    else settleNeeds(db, call, before)
  }

  return change
}

export const removeItem = (call: SignedInCall, { list_id, item_id }: ReadInputOf<'remove_item'>): Written =>
  changingList(call, list_id, ({ list: from }) => [takeOff(call, from, item_id, 'removed')])

const isMeant = (call: SignedInCall): ((one: Item) => boolean) => {
  const { seen, at } = call.made
  if (seen === 'everything') return ({ ticks }) => ticks.length > 0
  const by = asAuthor(authorOf(call.deps.db, call))

  return ({ ticks }) => ticks.some((tick) => tick.seq <= seen || (isSamePerson(tick.by, by) && tick.at <= at))
}

const itemsOn = (db: Database, list_id: string, call: SignedInCall): Item[] =>
  readItems(
    db,
    db
      .select({ id: item.id })
      .from(item)
      .where(and(eq(item.list_id, list_id), isNull(item.removed_at)))
      .all()
      .map(({ id }) => id),
    call.viewer.account,
  )

const pickedOn = (call: SignedInCall, list_id: string, item_ids: readonly string[]): Item[] => {
  const { deps, made, viewer } = call
  const ids = new Set(item_ids.flatMap((id) => itemIdsNamed(deps.db, list_id, id)))

  return readItems(deps.db, [...ids], viewer.account).filter(
    ({ ticks, removed, seq }) =>
      (ticks.length > 0 && removed === null) || (made.seen !== 'everything' && seq > made.seen),
  )
}

export const clearTicked = (
  call: SignedInCall,
  { list_id, item_ids }: ReadInputOf<'clear_ticked'>,
): Written =>
  changingList(call, list_id, ({ list: from }) => {
    const { db } = call.deps
    const meant =
      item_ids === undefined
        ? itemsOn(db, list_id, call).filter(isMeant(call))
        : pickedOn(call, list_id, item_ids)

    return meant.map(({ id }) => takeOff(call, from, id, 'cleared'))
  })

type OneOf = { item_id?: string | undefined; thing_id?: string | undefined }

type Target = { item_id: string } | { thing_id: string }

const targetOf = ({ item_id, thing_id }: OneOf): Target => {
  if (item_id !== undefined && thing_id === undefined) return { item_id }
  if (thing_id !== undefined && item_id === undefined) return { thing_id }

  throw refused('bad_request', 'Give either item_id or thing_id')
}

export const changingEither = (
  call: SignedInCall,
  which: OneOf,
  {
    item: onItem,
    thing: onThing,
  }: { item: (from: SeenList['list'], item_id: string) => Change; thing: (thing_id: string) => Change },
): Written => {
  const { db } = call.deps
  const target = targetOf(which)
  if ('item_id' in target) {
    mustHave(call.viewer, 'lists:write')

    return changingList(call, listOfItem(db, target.item_id), (seen) => [onItem(seen.list, target.item_id)])
  }

  mustHave(call.viewer, 'pantry:write')
  const found = db
    .select()
    .from(thing)
    .where(eq(thing.id, thingIdOf(db, target.thing_id)))
    .get()
  if (found === undefined) throw refused('not_found')
  pantrySeen(db, call.viewer, found.household_id, 'pantry:write')

  return writtenOf(db, [onThing(found.id)])
}

const resolveThing = (call: SignedInCall, id: string, keep: boolean): Change => {
  const { db } = call.deps
  const [found] = readThings(db, [id])
  if (found === undefined) throw refused('not_found')
  const removal = found.kept?.removal
  if (removal?.did === 'used_up') {
    return changeThing(db, call, id, { did: keep ? 'kept_there' : 'used_up', place_id: removal.place_id })
  }

  if (removal !== undefined || (keep && found.removed !== null)) {
    return changeThing(db, call, id, { did: keep ? 'kept' : 'removed' })
  }

  return {
    ...NOTHING,
    seq: lastSeq(db),
    at: call.now.toISOString(),
    by: null,
    kind: 'thing',
    id: found.id,
    list_id: null,
    household_id: found.household_id,
    thing: found,
  }
}

export const resolveKept = (call: SignedInCall, { keep, ...which }: ReadInputOf<'resolve_kept'>): Written =>
  changingEither(call, which, {
    item: (from, item_id) =>
      keep
        ? writeItem(call.deps.db, call, from, { item_id, deed: { did: 'kept' } })
        : takeOff(call, from, item_id, 'removed'),
    thing: (id) => resolveThing(call, id, keep),
  })
