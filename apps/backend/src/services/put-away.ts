import type { Change, Item, PutAway, Thing, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { isPutAwayAlready, needsToSettle } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { householdsSeen } from './access.ts'
import { noteBought, settleNeeds } from './bought.ts'
import { lastOfEach } from './changes.ts'
import { itemIdsNamed, linkToThing, readItems } from './items.ts'
import { halfSeen, joinsSeen } from './joined.ts'
import { changingList } from './lists.ts'
import { thingIdOf } from './things.ts'
import { addThing, changeThing, findThingFor, madeNext, takeItem } from './writes.ts'

type ListAtHome = Pick<SeenList['list'], 'id' | 'made_by'> & { household_id: string }

const atHome = (db: Database, { viewer }: SignedInCall, { list }: SeenList): ListAtHome => {
  const { id, household_id, made_by } = list
  if (household_id === null) throw refused('bad_request', 'The list has no household, so it has no pantry')
  if (!householdsSeen(db, viewer).some(({ household }) => household.id === household_id)) {
    throw refused('not_allowed', 'Only for those who have the pantry of the household')
  }

  return { id, household_id, made_by }
}

type Kept = Pick<Thing, 'id' | 'skips_pantry' | 'grams_per_dl'>

const thingFor = (db: Database, call: SignedInCall, household_id: string, item: Item): Kept => {
  const { name, section_id } = item
  const known = findThingFor(db, call, household_id, item)
  if (known !== undefined) return known

  const { id, thing } = addThing(db, call, household_id, { id: newId(), name, details: { section_id } })

  return { id, skips_pantry: thing?.skips_pantry ?? false, grams_per_dl: thing?.grams_per_dl ?? null }
}

const putInPantry = (
  db: Database,
  call: SignedInCall,
  { id, skips_pantry }: Kept,
  wanted: readonly PutAway[],
): Change[] => {
  const kept = wanted.filter(({ skip_pantry }) => skip_pantry !== true)
  const skips = kept.length === 0
  const remembered =
    skips === skips_pantry
      ? []
      : [changeThing(db, call, id, { did: 'details', details: { skips_pantry: skips } })]

  return [
    ...remembered,
    ...kept.map(({ place_id = null, amount = null, unit = null, spot }) =>
      changeThing(db, call, id, {
        did: 'put_away',
        place_id,
        added_id: newId(),
        amount,
        unit: amount === null ? null : unit,
        spot,
      }),
    ),
  ]
}

const byItem = (db: Database, call: SignedInCall, list_id: string, all: readonly PutAway[]) => {
  const seen = joinsSeen(db, call)
  const idOf = (item_id: string): string => {
    const [now] = readItems(db, itemIdsNamed(db, list_id, item_id), null)
    if (now === undefined) throw refused('not_found', `There is no item ${item_id}`)

    return halfSeen(db, now, item_id, seen).id
  }

  return [...Map.groupBy(all, ({ item_id }) => idOf(item_id))].map(([id, wanted]) => ({ id, wanted }))
}

const notInPantry = (
  { parts }: Item,
  wanted: readonly PutAway[],
  thing: Kept | undefined,
): ((part_id: string) => boolean) => {
  if (thing === undefined) return () => true
  const needs = parts.filter(({ kind }) => kind === 'need')
  const put = wanted.map(({ skip_pantry, amount = null, unit = null }) =>
    skip_pantry === true ? { amount: null, unit: null } : { amount, unit },
  )
  const settled = needsToSettle(needs, put, thing.grams_per_dl)
  const ids = new Set(needs.filter((_, at) => settled[at]).map(({ id }) => id))

  return (part_id) => ids.has(part_id)
}

const settle = (
  db: Database,
  call: SignedInCall,
  list: ListAtHome,
  item: Item,
  wanted: readonly PutAway[],
  counting: Kept | undefined,
): Item | null => {
  noteBought(db, call, list, item, { settles_needs: false })
  settleNeeds(db, call, item, notInPantry(item, wanted, counting))

  return readItems(db, [item.id], call.viewer.account)[0] ?? null
}

const meantOn = (
  db: Database,
  call: SignedInCall,
  list_id: string,
  id: string,
): { now: Item; item: Item } => {
  const [now] = readItems(db, itemIdsNamed(db, list_id, id), call.viewer.account)
  if (now === undefined) throw refused('not_found')

  return { now, item: halfSeen(db, now, id, joinsSeen(db, call)) }
}

const asMeant = (db: Database, thing: Kept, { thing_id }: Item): Kept =>
  thing_id !== null && thingIdOf(db, thing_id) === thing.id ? { ...thing, id: thing_id } : thing

const putAwayItem = (
  db: Database,
  call: SignedInCall,
  list: ListAtHome,
  { id, wanted }: { id: string; wanted: readonly PutAway[] },
): Change[] => {
  const { now, item } = meantOn(db, call, list.id, id)
  const is_there = isPutAwayAlready(item, madeNext(db, call))
  if (is_there && call.made.seen === 'everything') {
    throw refused('conflict', `${item.name} has been put away already. Count it in the pantry instead`)
  }

  const find = is_there ? findThingFor : thingFor
  const thing = find(db, call, list.household_id, item)
  if (thing !== undefined && (item === now || now.thing_id === null)) linkToThing(db, now.id, thing.id)
  const put = is_there || thing === undefined ? [] : putInPantry(db, call, asMeant(db, thing, item), wanted)
  const { change, taken } = takeItem(db, call, list, { item_id: id, deed: { did: 'put_away' } })
  if (taken === null) return [...put, change]

  const counting = is_there && thing?.skips_pantry ? undefined : thing
  const settled = settle(db, call, list, { ...taken, thing_id: thing?.id ?? null }, wanted, counting)

  return [...put, { ...change, item: settled }]
}

export const putAway = (
  call: SignedInCall,
  { list_id, items }: Pick<ReadInputOf<'put_away'>, 'list_id' | 'items'>,
): Written => {
  const { db } = call.deps
  const putAll = (seen: SeenList): Change[] => {
    const list = atHome(db, call, seen)

    return lastOfEach(byItem(db, call, list.id, items).flatMap((one) => putAwayItem(db, call, list, one)))
  }

  return changingList(call, list_id, putAll, putAll)
}
