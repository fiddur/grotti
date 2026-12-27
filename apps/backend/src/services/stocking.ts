import type { Change, NewStock, NewThing, Stock, Thing, ThingDeed } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { nameKey } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenHousehold } from './access.ts'
import type { Doing } from './sight.ts'

import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { mustHave, pantrySeen } from './access.ts'
import { lastOfEach } from './changes.ts'
import { placesOf } from './households.ts'
import { thingSeen } from './pantry.ts'
import { addPlace } from './places.ts'
import { readThings, thingIdOf, thingIdsLike } from './things.ts'
import { addThing, changeThing } from './writes.ts'

type AlwaysAtHome = Partial<Pick<Thing, 'always_at_home'>>

const alwaysAtHome = (
  { role }: SeenHousehold,
  before: AlwaysAtHome | undefined,
  wanted: boolean | undefined,
): AlwaysAtHome => {
  if (wanted === undefined || wanted === (before?.always_at_home ?? false)) return {}
  if (role !== 'runs') {
    throw refused('not_allowed', 'Only those who run the household choose what is always at home')
  }

  return { always_at_home: wanted }
}

interface Amount {
  level: Stock['level']
  amount?: number
  unit?: string
}

const countOf = ({ level, amount, unit }: Amount) =>
  level === 'some' && amount !== undefined
    ? { level, amount, unit: unit ?? null }
    : { level, amount: null, unit: null }

type Where = { place_id: string } | { place_id: null; is_gone: boolean }

const findPlace = (call: SignedInCall, household_id: string, wanted: NewStock, doing: Doing): Where => {
  const { db } = call.deps
  const { place_id, place: name, room } = wanted
  if (place_id !== undefined && name !== undefined) {
    throw refused('bad_request', 'Give either place_id or place, not both')
  }
  const places = placesOf(db, household_id)
  if (place_id !== undefined) {
    if (places.some(({ id }) => id === place_id)) return { place_id }
    if (call.made.seen === 'everything') throw refused('not_found', `There is no place ${place_id}`)

    return { place_id: null, is_gone: true }
  }
  if (name === undefined) return { place_id: null, is_gone: false }

  const isWanted = (place: { name: string; room: string }): boolean =>
    nameKey(place.name) === nameKey(name) && (room === undefined || nameKey(place.room) === nameKey(room))
  const known = places.find(isWanted)
  if (known !== undefined) return { place_id: known.id }

  mustHave(call.viewer, 'households:write')
  const made = addPlace(db, call.viewer, { household_id, name, room }, doing).places.find(isWanted)
  if (made === undefined) throw refused('failed')

  return { place_id: made.id }
}

type Stocked = ThingDeed & { did: 'counted' | 'put_away' }

const deedFor = (where: Where, wanted: NewStock): Stocked | null => {
  const { place_id } = where
  const { spot, level = 'some' } = wanted
  const counted = countOf({ ...wanted, level })
  if (place_id !== null || !where.is_gone) return { did: 'counted', place_id, spot, ...counted }
  if (level !== 'some') return null
  const { amount, unit } = counted

  return { did: 'put_away', place_id, added_id: newId(), amount, unit }
}

const knownThing = (db: Database, household_id: string, id: string, name: string): Thing | undefined => {
  const alike = readThings(db, thingIdsLike(db, household_id, { id, name }))
  const itself = thingIdOf(db, id)

  return alike.find((one) => one.id === itself) ?? alike.find(({ removed }) => removed === null)
}

export const addThings = (
  call: SignedInCall,
  { household_id, things }: Pick<ReadInputOf<'add_things'>, 'household_id' | 'things'>,
  doing: Doing,
): Change[] => {
  const { db } = call.deps
  const seen = pantrySeen(db, call.viewer, household_id, 'pantry:write')
  const counted = new Set<string>()

  const addOne = ({ id = newId(), name, stock = [], always_at_home, ...details }: NewThing): Change => {
    const before = knownThing(db, household_id, id, name)
    const counts = stock.flatMap((wanted) => {
      const deed = deedFor(findPlace(call, household_id, wanted, doing), wanted)

      return deed === null ? [] : [deed]
    })
    const added = addThing(
      db,
      call,
      household_id,
      { id, name, details: { ...details, ...alwaysAtHome(seen, before, always_at_home) } },
      counts,
    )

    for (const { place_id } of counts.filter(({ did }) => did === 'counted')) {
      const key = `${added.id} ${place_id ?? ''}`
      if (counted.has(key)) {
        throw refused('bad_request', `${name} is there twice in the same place. Add the amounts up first`)
      }
      counted.add(key)
    }

    return added
  }

  return lastOfEach(things.map(addOne))
}

export const updateThing = (
  call: SignedInCall,
  { thing_id, always_at_home, ...wanted }: Omit<ReadInputOf<'update_thing'>, 'change' | 'acting_for'>,
): Change[] => {
  const { db } = call.deps
  const before = thingSeen(db, call.viewer, thing_id, 'pantry:write')
  const seen = pantrySeen(db, call.viewer, before.household_id, 'pantry:write')
  const { name, other_names, note, section_id, skips_pantry, grams_per_dl } = wanted
  const details = {
    ...(name === undefined ? {} : { name }),
    ...(other_names === undefined ? {} : { other_names }),
    ...(note === undefined ? {} : { note }),
    ...(section_id === undefined ? {} : { section_id: section_id === '' ? null : section_id }),
    ...(skips_pantry === undefined ? {} : { skips_pantry }),
    ...(grams_per_dl === undefined ? {} : { grams_per_dl: grams_per_dl === 0 ? null : grams_per_dl }),
    ...alwaysAtHome(seen, before, always_at_home),
  }
  if (Object.keys(details).length === 0) return []

  return [changeThing(db, call, before.id, { did: 'details', details })]
}

export const doToThing = (call: SignedInCall, thing_id: string, deed: ThingDeed): Change[] => {
  const { db } = call.deps
  const { id } = thingSeen(db, call.viewer, thing_id, 'pantry:write')

  return [changeThing(db, call, id, deed)]
}

export const setStock = (
  call: SignedInCall,
  { thing_id, place_id, spot, ...counted }: ReadInputOf<'set_stock'>,
): Change[] => doToThing(call, thing_id, { did: 'counted', place_id, spot, ...countOf(counted) })

export const moveStock = (
  call: SignedInCall,
  { thing_id, from_place_id, to_place_id, amount, unit }: ReadInputOf<'move_stock'>,
): Change[] => {
  if (from_place_id === to_place_id) throw refused('bad_request', 'It is there already')
  if (amount === 0) throw refused('bad_request', 'Give an amount above 0, or none to move everything')

  return doToThing(call, thing_id, {
    did: 'moved',
    from_place_id,
    to_place_id,
    added_id: newId(),
    amount: amount ?? null,
    unit: amount === undefined ? null : (unit ?? null),
  })
}
