import type { Change, Item, ListLang, Thing, ThingDetails, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { isSameName, namesBeside } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { refused } from '../refusal.ts'
import { householdsSeen, isOutsider, mustHave } from './access.ts'
import { writtenOf } from './changes.ts'
import { itemIdsNamed, readItems } from './items.ts'
import { changingList } from './lists.ts'
import { thingSeen } from './pantry.ts'
import { readThings } from './things.ts'
import { changeThing, joinItems, joinThings } from './writes.ts'

const mustSeePantry = ({ deps, viewer }: SignedInCall, { list }: SeenList): void => {
  mustHave(viewer, 'pantry:write')
  if (list.household_id === null) {
    throw refused('bad_request', 'The list has no household, so it has no pantry')
  }
  if (!householdsSeen(deps.db, viewer).some(({ household }) => household.id === list.household_id)) {
    throw refused('not_allowed', 'Only for those who have the pantry of the household')
  }
}

const thingOfBoth = (db: Database, item: Item, other: Item): string | null => {
  const ids = [item, other].flatMap(({ thing_id }) => thing_id ?? [])
  const there = readThings(db, ids).filter(({ removed }) => removed === null)

  return ids.find((id) => there.some((thing) => thing.id === id)) ?? ids.at(0) ?? null
}

const mustNotTellWhatIsAtHome = (seen: SeenList, thing_id: string | null, both: readonly Item[]): void => {
  const isNewToNeeds = both.some(
    (one) => one.thing_id !== thing_id && one.parts.some(({ kind }) => kind === 'need'),
  )
  if (isNewToNeeds && isOutsider(seen)) {
    throw refused('not_allowed', 'What is at home counts for a need, so only the household may move one')
  }
}

const namesNotKnown = (
  thing: Thing,
  lang: ListLang,
  { kept, joined }: { kept: string; joined: string },
): Pick<ThingDetails, 'other_names' | 'lang_names'> => {
  const { name, other_names, lang_names = [] } = thing
  const names = [name, ...namesBeside(thing)]
  const isKnown =
    names.some((one) => isSameName(one, kept)) || lang_names.some((named) => named.lang === lang)
  const inLang = lang === 'as_written' || isKnown ? [] : [{ lang, name: kept }]
  const known = [...names, ...inLang.map((one) => one.name)]

  return {
    ...(known.some((one) => isSameName(one, joined)) ? {} : { other_names: [...other_names, joined] }),
    ...(inLang.length === 0 ? {} : { lang_names: inLang }),
  }
}

const rememberSame = (call: SignedInCall, { lang }: SeenList['list'], item: Item, other: Item): Change[] => {
  const { db } = call.deps
  const inPantry = ({ thing_id }: Item): Thing | undefined =>
    readThings(db, thing_id === null ? [] : [thing_id]).find(({ removed }) => removed === null)
  const [own, theirs] = [inPantry(item), inPantry(other)]
  const joined =
    own === undefined || theirs === undefined || own.id === theirs.id
      ? []
      : [joinThings(db, call, [own, theirs])]
  const thing = joined[0]?.thing ?? own ?? theirs
  if (thing === undefined) return []

  const details = namesNotKnown(thing, lang, { kept: item.name, joined: (own ? other : item).name })

  return Object.keys(details).length === 0
    ? joined
    : [...joined, changeThing(db, call, thing.id, { did: 'details', details })]
}

export const mergeItems = (
  call: SignedInCall,
  { list_id, item_id, other_id, in_pantry_too = false }: ReadInputOf<'merge_items'>,
): Written =>
  changingList(call, list_id, (seen) => {
    const { db } = call.deps
    const itemWith = (id: string): Item => {
      const [found] = readItems(db, itemIdsNamed(db, list_id, id), null)
      if (found === undefined || found.removed !== null) throw refused('not_found', `There is no item ${id}`)

      return found
    }
    const [item, other] = [itemWith(item_id), itemWith(other_id)]
    if (in_pantry_too) mustSeePantry(call, seen)
    if (item.id === other.id) return []
    mustNotTellWhatIsAtHome(seen, thingOfBoth(db, item, other), [item, other])
    const remembered = in_pantry_too ? rememberSame(call, seen.list, item, other) : []
    const [one, two] = [itemWith(item.id), itemWith(other.id)]

    return [...remembered, joinItems(db, call, seen.list, [one, two], thingOfBoth(db, one, two))]
  })

export const mergeThings = (
  call: SignedInCall,
  { thing_id, other_id }: ReadInputOf<'merge_things'>,
): Written => {
  const { db } = call.deps
  const thingWith = (id: string): Thing => {
    const found = thingSeen(db, call.viewer, id, 'pantry:write')
    if (found.removed !== null) throw refused('not_found', `There is no thing ${id}`)

    return found
  }
  const [thing, other] = [thingWith(thing_id), thingWith(other_id)]
  if (thing.id === other.id) return writtenOf([])
  if (thing.household_id !== other.household_id) {
    throw refused('bad_request', 'They are in different households')
  }

  return writtenOf([joinThings(db, call, [thing, other])])
}
