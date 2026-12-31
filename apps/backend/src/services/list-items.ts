import type { Change, Item, ItemDeed, NewItem, Thing, ThingDeed, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'
import type { SQL } from 'drizzle-orm'

import { isSamePerson, nameKey } from '@grotti/shared'
import { and, desc, eq, inArray, isNotNull, lte, notInArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Made, SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { change, item, itemAlias, list, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { mustHave, pantrySeen } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { noteBought, settleNeeds } from './bought.ts'
import { lastSeq, NOTHING, writtenOf } from './changes.ts'
import { sectionNamed } from './households.ts'
import { itemIdsNamed, itemsOn, readItems } from './items.ts'
import { halfSeen, halvesSeen, joinsSeen } from './joined.ts'
import { changingList } from './lists.ts'
import { readThings, sectionOfThing, thingIdOf, thingNamed } from './things.ts'
import { afterWhatWasSeen, changeThing, takeItem, writeItem } from './writes.ts'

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

export const knownFor = (
  db: Database,
  household_id: string | null,
  { name, thing_id, section_id }: Pick<NewItem, 'name' | 'thing_id' | 'section_id'>,
) => {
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

export const addItem = (call: SignedInCall, { list: into }: SeenList, wanted: NewItem): Change => {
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

export const withIdsInOrder = (items: readonly NewItem[]): NewItem[] => {
  const ids = items.map(newId).toSorted()

  return items.map((one, at) => ({ ...one, id: one.id ?? ids[at] }))
}

export const addItems = (call: SignedInCall, { list_id, items }: ReadInputOf<'add_items'>): Written =>
  changingList(call, list_id, (seen) => withIdsInOrder(items).map((one) => addItem(call, seen, one)))

export const changeItem = (
  call: SignedInCall,
  { list_id, item_id }: { list_id: string; item_id: string },
  deed: ItemDeed,
): Written =>
  changingList(call, list_id, (seen) => [writeItem(call.deps.db, call, seen.list, { item_id, deed })])

interface SectionWanted {
  section_id: string | null | undefined
  made: Change[]
}

const sectionNamedOn = (
  call: SignedInCall,
  { household_id }: Pick<SeenList['list'], 'household_id'>,
  name: string,
): SectionWanted => {
  const { deps, viewer, made, now } = call
  if (household_id === null) {
    if (made.seen === 'everything') throw refused('not_found', 'The list has no sections')

    return { section_id: undefined, made: [] }
  }
  const by = authorOf(deps.db, call)
  const found = sectionNamed(deps.db, viewer, household_id, name, { by: by.id, at: made.at })
  if (found.made === null) return { section_id: found.id, made: [] }
  const about = { kind: 'household' as const, id: household_id, list_id: null, household_id }

  return {
    section_id: found.id,
    made: [{ at: now.toISOString(), by: asAuthor(by), ...about, ...NOTHING, ...found.made }],
  }
}

export const updateItem = (call: SignedInCall, input: ReadInputOf<'update_item'>): Written => {
  const { name, section_id, section_name, add_labels = [], remove_labels = [], ...which } = input
  if (
    name === undefined &&
    section_id === undefined &&
    section_name === undefined &&
    add_labels.length === 0 &&
    remove_labels.length === 0
  ) {
    throw refused('bad_request', 'Give a name, a section_id, a section_name or labels')
  }
  if (section_id !== undefined && section_name !== undefined) {
    throw refused('bad_request', 'Give either section_id or section_name')
  }
  if (add_labels.some((id) => remove_labels.includes(id))) {
    throw refused('bad_request', 'A label can not be both added and removed')
  }

  return changingList(call, which.list_id, ({ list: on }) => {
    const section =
      section_name === undefined
        ? { section_id: section_id === '' ? null : section_id, made: [] }
        : sectionNamedOn(call, on, section_name)
    const deed = {
      did: 'details' as const,
      name,
      section_id: section.section_id,
      add_labels,
      remove_labels,
    }

    return [writeItem(call.deps.db, call, on, { item_id: which.item_id, deed }), ...section.made]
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
  const { change: written, taken } = takeItem(db, call, from, { item_id, deed: { did } })
  if (taken === null) return written

  if (taken.ticks.length > 0) noteBought(db, call, from, taken, { settles_needs: true })
  else settleNeeds(db, call, taken)
  const [settled = null] = readItems(db, [written.id], call.viewer.account)

  return { ...written, item: settled }
}

export const removeItem = (call: SignedInCall, { list_id, item_id }: ReadInputOf<'remove_item'>): Written =>
  changingList(call, list_id, ({ list: from }) => [takeOff(call, from, item_id, 'removed')])

const whatWasSeen = ({ deps, made: { seen } }: SignedInCall): Made['seen'] => {
  const isFromBeforeARestore = seen !== 'everything' && seen > lastSeq(deps.db)

  return isFromBeforeARestore ? 0 : seen
}

const isMeant = (call: SignedInCall): ((one: Item) => boolean) => {
  const seen = whatWasSeen(call)
  if (seen === 'everything') return ({ ticks }) => ticks.length > 0
  const author = authorOf(call.deps.db, call)
  const by = asAuthor(author)
  const at = afterWhatWasSeen(call.deps.db, call, author)

  return ({ ticks }) => ticks.some((tick) => tick.seq <= seen || (isSamePerson(tick.by, by) && tick.at <= at))
}

const pickedOn = (call: SignedInCall, list_id: string, item_ids: readonly string[]): Item[] => {
  const { deps, viewer } = call
  const { db } = deps
  const seen = whatWasSeen(call)
  const picked = item_ids
    .flatMap((id) =>
      readItems(db, itemIdsNamed(db, list_id, id), viewer.account).map((one) =>
        halfSeen(db, one, id, joinsSeen(db, call)),
      ),
    )
    .filter(
      ({ ticks, removed, seq }) =>
        (ticks.length > 0 && removed === null) || (seen !== 'everything' && seq > seen),
    )

  return [...new Map(picked.map((one) => [one.id, one])).values()]
}

export const clearTicked = (
  call: SignedInCall,
  { list_id, item_ids }: ReadInputOf<'clear_ticked'>,
): Written =>
  changingList(call, list_id, ({ list: from }) => {
    const { db } = call.deps
    const meant =
      item_ids === undefined
        ? itemsOn(db, list_id, call.viewer.account)
            .flatMap((one) => halvesSeen(db, one, joinsSeen(db, call)))
            .filter(isMeant(call))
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

  return writtenOf([onThing(target.thing_id)])
}

const isSettled = (
  { kept, removed, seq }: Pick<Item | Thing, 'kept' | 'removed' | 'seq'>,
  seen: Made['seen'],
  keep: boolean,
): boolean => kept === null && (removed === null || !keep) && (seen === 'everything' || seq <= seen)

const removalSeen = (db: Database, { id, also_ids }: Thing, seen: number) => {
  const lastThat = (condition: SQL) =>
    db
      .select()
      .from(change)
      .where(
        and(
          eq(change.kind, 'thing'),
          inArray(change.object_id, [id, ...also_ids]),
          condition,
          lte(change.seq, seen),
        ),
      )
      .orderBy(desc(change.seq))
      .limit(1)
      .get()
  if (lastThat(notInArray(change.did, ['used_up', 'kept_there']))?.did === 'removed') {
    return { did: 'removed' as const, place_id: null }
  }
  const last = lastThat(inArray(change.did, ['used_up', 'kept', 'kept_there']))

  return last?.did === 'used_up' ? { did: last.did, place_id: last.place_id } : null
}

const thingChoice = (db: Database, found: Thing, seen: Made['seen'], keep: boolean): ThingDeed | null => {
  if (isSettled(found, seen, keep)) return null
  const marked = found.kept?.removal
  const removal =
    seen === 'everything' || (marked !== undefined && marked.seq <= seen)
      ? (marked ?? found.removed)
      : (removalSeen(db, found, seen) ?? marked ?? found.removed)
  if (removal === null) return null

  return removal.did === 'used_up'
    ? { did: keep ? 'kept_there' : 'used_up', place_id: removal.place_id }
    : { did: keep ? 'kept' : 'removed' }
}

const asItIs = (
  { now }: SignedInCall,
  kind: 'item' | 'thing',
  found: { id: string; seq: number },
  more: Partial<Change>,
): Change => ({
  ...NOTHING,
  seq: found.seq,
  at: now.toISOString(),
  by: null,
  kind,
  id: found.id,
  list_id: null,
  household_id: null,
  ...more,
})

const resolveThing = (call: SignedInCall, id: string, keep: boolean): Change => {
  const { db } = call.deps
  const [thingNow] = readThings(db, [thingIdOf(db, id)])
  if (thingNow === undefined) throw refused('not_found')
  const deed = thingChoice(db, thingNow, whatWasSeen(call), keep)

  return deed === null
    ? asItIs(call, 'thing', thingNow, { household_id: thingNow.household_id, thing: thingNow })
    : changeThing(db, call, id, deed)
}

const resolveItem = (call: SignedInCall, from: SeenList['list'], item_id: string, keep: boolean): Change => {
  const { db } = call.deps
  const [itemNow] = readItems(db, itemIdsNamed(db, from.id, item_id), call.viewer.account)
  if (itemNow === undefined) throw refused('not_found')
  if (isSettled(itemNow, whatWasSeen(call), keep)) {
    return asItIs(call, 'item', itemNow, { list_id: from.id, household_id: from.household_id, item: itemNow })
  }

  return keep
    ? writeItem(db, call, from, { item_id, deed: { did: 'kept' } })
    : takeOff(call, from, item_id, 'removed')
}

export const resolveKept = (call: SignedInCall, { keep, ...which }: ReadInputOf<'resolve_kept'>): Written =>
  changingEither(call, which, {
    item: (from, item_id) => resolveItem(call, from, item_id, keep),
    thing: (id) => resolveThing(call, id, keep),
  })
