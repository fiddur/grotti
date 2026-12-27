import type { Change, Item, PutAway, Thing, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { householdsSeen } from './access.ts'
import { noteBought } from './bought.ts'
import { lastOfEach } from './changes.ts'
import { itemIdsNamed, readItems } from './items.ts'
import { changingList } from './lists.ts'
import { readThings, thingNamed } from './things.ts'
import { addThing, changeThing, writeItem } from './writes.ts'

type ListAtHome = Pick<SeenList['list'], 'id' | 'made_by'> & { household_id: string }

const atHome = (db: Database, { viewer }: SignedInCall, { list }: SeenList): ListAtHome => {
  const { id, household_id, made_by } = list
  if (household_id === null) throw refused('bad_request', 'The list has no household, so it has no pantry')
  if (!householdsSeen(db, viewer).some(({ household }) => household.id === household_id)) {
    throw refused('not_allowed', 'Only for those who have the pantry of the household')
  }

  return { id, household_id, made_by }
}

const isPutAwayAlready = ({ removals, ticks }: Item): boolean =>
  removals.some(
    ({ did, at }) => did === 'put_away' && !ticks.some((tick) => Date.parse(tick.at) > Date.parse(at)),
  )

type Kept = Pick<Thing, 'id' | 'skips_pantry'>

const thingFor = (
  db: Database,
  call: SignedInCall,
  household_id: string,
  { name, thing_id, section_id }: Item,
): Kept => {
  const [linked] = readThings(db, [thing_id ?? ''])
  if (linked?.removed === null) return linked

  const [named] = readThings(db, [thingNamed(db, household_id, name) ?? ''])
  if (named !== undefined) return named

  const { id, thing } = addThing(db, call, household_id, { id: newId(), name, details: { section_id } })

  return { id, skips_pantry: thing?.skips_pantry ?? false }
}

const putInPantry = (
  db: Database,
  call: SignedInCall,
  { id, skips_pantry }: Kept,
  kept: readonly PutAway[],
): Change[] => {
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
  const found = all.map((one) => {
    const [id] = itemIdsNamed(db, list_id, one.item_id)
    if (id === undefined) throw refused('not_found', `There is no item ${one.item_id}`)

    return { id, one }
  })

  return [...Map.groupBy(found, ({ id }) => id)].flatMap(([id, wanted]) =>
    readItems(db, [id], call.viewer.account).map((item) => ({
      item,
      wanted: wanted.map(({ one }) => one),
    })),
  )
}

const putAwayItem = (
  db: Database,
  call: SignedInCall,
  list: ListAtHome,
  item: Item,
  wanted: readonly PutAway[],
): Change[] => {
  const takeOff = () => writeItem(db, call, list, { item_id: item.id, deed: { did: 'put_away' } })
  if (isPutAwayAlready(item)) return [takeOff()]

  const kept = wanted.filter(({ skip_pantry }) => skip_pantry !== true)
  const thing = thingFor(db, call, list.household_id, item)
  const put = putInPantry(db, call, thing, kept)
  const taken = takeOff()
  if (item.removed === null && taken.item?.removed) {
    noteBought(
      db,
      call,
      list,
      { ...item, thing_id: thing.id },
      { settles_needs: kept.length === 0 || kept.some(({ amount }) => amount === undefined) },
    )
  }

  return [...put, taken]
}

export const putAway = (
  call: SignedInCall,
  { list_id, items }: Pick<ReadInputOf<'put_away'>, 'list_id' | 'items'>,
): Written =>
  changingList(call, list_id, (seen) => {
    const { db } = call.deps
    const list = atHome(db, call, seen)

    return lastOfEach(
      byItem(db, call, list.id, items).flatMap(({ item, wanted }) =>
        putAwayItem(db, call, list, item, wanted),
      ),
    )
  })
