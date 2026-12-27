import type { Change, NewStock, NewThing, Stock, Thing, ThingDeed } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { hasRight, nameKey } from '@grotti/shared'

import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenHousehold } from './access.ts'
import type { Doing } from './sight.ts'

import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { pantrySeen } from './access.ts'
import { lastOfEach } from './changes.ts'
import { placesOf, sectionsOf } from './households.ts'
import { thingSeen } from './pantry.ts'
import { addPlace } from './places.ts'
import { addThing, changeThing, findThing } from './writes.ts'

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

interface Where {
  place_id: string | null
  is_gone: boolean
}

const wherePlaced = (place_id: string | null): Where => ({ place_id, is_gone: false })

const placeNamed = (
  call: SignedInCall,
  { household: { id: household_id }, role }: SeenHousehold,
  { name, room }: { name: string; room: string | undefined },
  doing: Doing,
): Where => {
  const { db } = call.deps
  const isWanted = (place: { name: string; room: string }): boolean =>
    nameKey(place.name) === nameKey(name) && (room === undefined || nameKey(place.room) === nameKey(room))
  const found = placesOf(db, household_id).filter(isWanted)
  const rooms = new Set(found.map((one) => nameKey(one.room)))
  const known = rooms.size > 1 ? found.find((one) => one.room === '') : found.at(0)
  if (known !== undefined) return wherePlaced(known.id)
  if (rooms.size > 1) {
    throw refused('bad_request', `There are several places named ${name}. Give the room too`)
  }

  if (role !== 'runs' || !hasRight(call.viewer.rights, 'households:write')) {
    const who = 'Only those who run the household make new places, and an app needs households:write'
    throw refused('not_allowed', `There is no place ${name}. ${who}`)
  }
  const made = addPlace(db, call.viewer, { household_id, name, room }, doing).places.find(isWanted)
  if (made === undefined) throw refused('failed')

  return wherePlaced(made.id)
}

const findPlace = (call: SignedInCall, seen: SeenHousehold, wanted: NewStock, doing: Doing): Where => {
  const { place_id, place: name, room } = wanted
  if (place_id !== undefined && name !== undefined) {
    throw refused('bad_request', 'Give either place_id or place, not both')
  }
  if (name !== undefined) return placeNamed(call, seen, { name, room }, doing)
  if (place_id === undefined && room !== undefined) {
    throw refused('bad_request', `Give the name of a place in ${room}`)
  }
  if (place_id === undefined) return wherePlaced(null)
  if (placesOf(call.deps.db, seen.household.id).some(({ id }) => id === place_id)) {
    return wherePlaced(place_id)
  }
  if (call.made.seen === 'everything') throw refused('not_found', `There is no place ${place_id}`)

  return { place_id: null, is_gone: true }
}

const hasNoneWithoutPlace = (thing: Thing | undefined): boolean =>
  thing === undefined ||
  thing.stock.every(({ place_id, level }) => place_id !== null || level === 'out' || level === 'not_counted')

const deedsFor = (before: Thing | undefined, { place_id, is_gone }: Where, wanted: NewStock): ThingDeed[] => {
  const { spot, level = 'some' } = wanted
  const counted = countOf({ ...wanted, level })
  if (!is_gone) return [{ did: 'counted', place_id, spot, ...counted }]
  if (!hasNoneWithoutPlace(before)) return []
  if (level === 'plenty') return [{ did: 'counted', place_id, ...counted }]
  const { amount, unit } = counted

  return level === 'some' ? [{ did: 'put_away', place_id, added_id: newId(), amount, unit }] : []
}

const MOST_AMOUNTS = 3000
const MOST_NEW_PLACES = 200

export const addThings = (
  call: SignedInCall,
  { household_id, things }: Pick<ReadInputOf<'add_things'>, 'household_id' | 'things'>,
  doing: Doing,
): Change[] => {
  const { db } = call.deps
  const seen = pantrySeen(db, call.viewer, household_id, 'pantry:write')
  if (things.flatMap(({ stock = [] }) => stock).length > MOST_AMOUNTS) {
    throw refused('too_large', `Send at most ${MOST_AMOUNTS} amounts at a time`)
  }
  const places = placesOf(db, household_id).length
  const sections = sectionsOf(db, household_id).map(({ id }) => id)
  const counted = new Set<string>()

  const addOne = ({ id = newId(), name, stock = [], always_at_home, ...details }: NewThing): Change => {
    const { section_id } = details
    if (call.made.seen === 'everything' && section_id !== undefined && !sections.includes(section_id)) {
      throw refused('not_found', `There is no section ${section_id} for ${name}`)
    }
    const before = findThing(db, call, household_id, { id, name, details })
    const placed = stock.map((wanted) => ({ wanted, where: findPlace(call, seen, wanted, doing) }))
    if (placesOf(db, household_id).length > places + MOST_NEW_PLACES) {
      throw refused('too_large', `Make at most ${MOST_NEW_PLACES} new places at a time`)
    }
    const added = addThing(
      db,
      call,
      household_id,
      { id, name, details: { ...details, ...alwaysAtHome(seen, before, always_at_home) } },
      placed.flatMap(({ wanted, where }) => deedsFor(before, where, wanted)),
    )

    for (const { place_id } of placed.map(({ where }) => where).filter(({ is_gone }) => !is_gone)) {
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
