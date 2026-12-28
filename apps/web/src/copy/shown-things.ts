import type { InputOf, Item, Made, NewThing, PutAway, Thing, ThingDeed } from '@grotti/shared'

import {
  countedAs,
  detailsToWrite,
  hasId,
  mergeThing,
  newThing,
  thingToAddTo,
  thingToPutIn,
} from '@grotti/shared'

import type { Waiting } from './waiting.ts'

export interface Doing {
  waiting: Waiting
  made: Made
}

export interface Building<One> {
  all: readonly One[]
  unsent: readonly string[]
}

export const put = <One extends { id: string }>({ all, unsent }: Building<One>, one: One): Building<One> => ({
  all: all.some(({ id }) => id === one.id)
    ? all.map((held) => (held.id === one.id ? one : held))
    : [...all, one],
  unsent: [...unsent, one.id],
})

export const findThing = (things: readonly Thing[], thing_id: string): Thing | undefined =>
  things.find((thing) => hasId(thing, thing_id))

const withDeeds = (
  building: Building<Thing>,
  made: Made,
  thing: Thing | undefined,
  deeds: readonly ThingDeed[],
): Building<Thing> =>
  thing === undefined || deeds.length === 0
    ? building
    : put(
        building,
        deeds.reduce((one, deed) => mergeThing(one, made, deed), thing),
      )

const withNew = (
  building: Building<Thing>,
  household_id: string,
  { waiting, made }: Doing,
  news: readonly NewThing[],
): Building<Thing> =>
  news.reduce((so_far, { id = waiting.id, name, stock = [], ...details }) => {
    const known = thingToAddTo(so_far.all, made, { id, name, details })
    const added =
      known === undefined
        ? newThing(household_id, made, { id, name, ...details })
        : mergeThing(known, made, { did: 'added', id, name, details })
    const counted = stock.map(({ place_id = null, level = 'some', amount, unit, spot }): ThingDeed => ({
      did: 'counted',
      place_id,
      spot,
      ...countedAs({ level, amount, unit }),
    }))

    return withDeeds(put(so_far, added), made, added, counted)
  }, building)

const resolved = (thing: Thing | undefined, keep: boolean): ThingDeed[] => {
  const removal = thing?.kept?.removal
  if (removal === undefined) return []
  const { did, place_id } = removal
  if (did === 'used_up') return [{ did: keep ? 'kept_there' : 'used_up', place_id }]

  return [{ did: keep ? 'kept' : 'removed' }]
}

const counting = ({
  place_id,
  spot,
  level,
  amount,
  unit,
}: Pick<InputOf<'set_stock'>, 'place_id' | 'spot' | 'level' | 'amount' | 'unit'>): ThingDeed[] => {
  if (level !== undefined) {
    return [{ did: 'counted', place_id, spot, ...countedAs({ level, amount, unit }) }]
  }

  return spot === undefined ? [] : [{ did: 'spot', place_id, spot }]
}

const moving = (
  added_id: string,
  wanted: Pick<InputOf<'move_stock'>, 'from_place_id' | 'to_place_id' | 'amount' | 'unit' | 'spot'>,
): ThingDeed => {
  const { from_place_id, to_place_id, amount, unit, spot } = wanted

  return {
    did: 'moved',
    from_place_id,
    to_place_id,
    added_id,
    amount: amount ?? null,
    unit: amount === undefined ? null : (unit ?? null),
    spot,
  }
}

const deedOn = (
  { waiting }: Doing,
  find: (thing_id: string) => Thing | undefined,
): { thing_id: string | undefined; deeds: ThingDeed[] } | undefined => {
  switch (waiting.operation) {
    case 'update_thing': {
      const { thing_id, ...wanted } = waiting.input
      const details = detailsToWrite(wanted)

      return { thing_id, deeds: Object.keys(details).length === 0 ? [] : [{ did: 'details', details }] }
    }
    case 'set_stock':
      return { thing_id: waiting.input.thing_id, deeds: counting(waiting.input) }
    case 'move_stock':
      return { thing_id: waiting.input.thing_id, deeds: [moving(waiting.id, waiting.input)] }
    case 'use_up': {
      const { thing_id, place_id } = waiting.input

      return { thing_id, deeds: [{ did: 'used_up', place_id }] }
    }
    case 'remove_thing':
      return { thing_id: waiting.input.thing_id, deeds: [{ did: 'removed' }] }
    case 'restore_thing':
      return { thing_id: waiting.input.thing_id, deeds: [{ did: 'restored' }] }
    case 'resolve_kept': {
      const { thing_id, keep } = waiting.input

      return { thing_id, deeds: thing_id === undefined ? [] : resolved(find(thing_id), keep) }
    }
    case 'add_comment': {
      const { id: comment_id = waiting.id, thing_id, text } = waiting.input

      return { thing_id, deeds: [{ did: 'commented', comment_id, text }] }
    }
    default:
      return undefined
  }
}

export const doneInPantry = (
  building: Building<Thing>,
  household_id: string,
  doing: Doing,
): Building<Thing> => {
  const { waiting, made } = doing
  if (waiting.operation === 'add_things') {
    return waiting.input.household_id === household_id
      ? withNew(building, household_id, doing, waiting.input.things)
      : building
  }
  if (waiting.operation === 'delete_comment') {
    const { comment_id } = waiting.input
    const thing = building.all.find(({ comments }) => comments.some(({ id }) => id === comment_id))

    return withDeeds(building, made, thing, [{ did: 'comment_deleted', comment_id }])
  }
  const find = (thing_id: string) => findThing(building.all, thing_id)
  const on = deedOn(doing, find)

  return on?.thing_id === undefined ? building : withDeeds(building, made, find(on.thing_id), on.deeds)
}

export const putInPantry = (
  building: Building<Thing>,
  household_id: string,
  { waiting, made }: Doing,
  item: Item,
  wanted: readonly PutAway[],
): Building<Thing> => {
  const { name, section_id } = item
  const known = thingToPutIn(building.all, made, item)
  const thing = known ?? newThing(household_id, made, { id: `${waiting.id}-${item.id}`, name, section_id })
  const kept = wanted.filter(({ skip_pantry }) => skip_pantry !== true)
  const skips_pantry = kept.length === 0
  const remembered: ThingDeed[] =
    skips_pantry === thing.skips_pantry ? [] : [{ did: 'details', details: { skips_pantry } }]
  const put_away = kept.map(({ place_id = null, amount = null, unit = null, spot }, at): ThingDeed => ({
    did: 'put_away',
    place_id,
    added_id: `${waiting.id}-${item.id}-${at}`,
    amount,
    unit: amount === null ? null : unit,
    ...(spot === undefined ? {} : { spot }),
  }))

  return withDeeds(known === undefined ? put(building, thing) : building, made, thing, [
    ...remembered,
    ...put_away,
  ])
}
