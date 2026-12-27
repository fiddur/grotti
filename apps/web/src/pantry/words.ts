import type { Item, Say, Stock, TextKey, Thing, Touch } from '@grotti/shared'

import { addUp, hasId } from '@grotti/shared'

import type { ShownList, ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Did } from '../kept.tsx'

import { isTicked, thingFor } from '../copy/shown.ts'
import { momentOf } from '../dates.ts'
import { amountIn, isMe, whoIs } from '../lists/words.ts'

export const pantryOf = ({ pantries }: Here, household_id: string | null | undefined) =>
  pantries.find((pantry) => pantry.household_id === household_id)

export const isAtHome = ({ level }: Pick<Stock, 'level'>): boolean => level === 'some' || level === 'plenty'

export const placeName = ({ places }: ShownPantry, place_id: string | null, say: Say): string =>
  places.find(({ id }) => id === place_id)?.name ?? say('without_place')

const levels = {
  plenty: 'level_plenty',
  some: 'level_some',
  out: 'level_out',
  not_counted: 'not_counted_yet',
} as const

export const levelName = (level: Stock['level'], say: Say): string => say(levels[level])

export const howMuch = (
  here: Here,
  household_id: string,
  { level, amounts }: Pick<Stock, 'level' | 'amounts'>,
): string =>
  level === 'some' && amounts.length > 0 ? amountIn(here, household_id, amounts) : levelName(level, here.say)

export const stockHere = ({ stock }: Thing, { places }: ShownPantry): Stock[] => {
  const order = ({ place_id }: Stock) => {
    const at = places.findIndex(({ id }) => id === place_id)

    return at === -1 ? places.length : at
  }

  return stock.filter(isAtHome).toSorted((one, other) => order(one) - order(other))
}

export const inTotal = ({
  stock,
  grams_per_dl,
}: Pick<Thing, 'stock' | 'grams_per_dl'>): Pick<Stock, 'level' | 'amounts'> => {
  if (stock.some(({ level }) => level === 'plenty')) return { level: 'plenty', amounts: [] }
  const there = stock.filter(isAtHome)
  if (there.length === 0) return { level: stock.length === 0 ? 'not_counted' : 'out', amounts: [] }

  return {
    level: 'some',
    amounts: addUp(
      there.flatMap(({ amounts }) => amounts),
      grams_per_dl,
    ),
  }
}

export const whereAll = (here: Here, pantry: ShownPantry, thing: Thing): string => {
  const there = stockHere(thing, pantry)

  return there
    .map((stock) => {
      const name = placeName(pantry, stock.place_id, here.say)
      if (there.length === 1 || (stock.level === 'some' && stock.amounts.length === 0)) return name
      const how_much = howMuch(here, pantry.household_id, stock)

      return `${name} ${stock.level === 'plenty' ? how_much.toLowerCase() : how_much}`
    })
    .join(', ')
}

export interface OnList {
  list: ShownList['list']
  item: Item
}

export const onListsOf = (here: Here, { household_id, things }: ShownPantry): Map<string, OnList[]> => {
  const all = here.lists
    .filter(({ list }) => list.household_id === household_id)
    .toSorted((one, other) => one.list.name.localeCompare(other.list.name))
    .flatMap(({ list, items }) =>
      items
        .filter((item) => !isTicked(item))
        .flatMap((item) => {
          const thing = thingFor(things, item)

          return thing === undefined ? [] : [{ thing_id: thing.id, list, item }]
        }),
    )

  return new Map(
    all.map(({ thing_id }) => [thing_id, all.filter((one) => one.thing_id === thing_id)] as const),
  )
}

type HowLast = 'counted' | 'put_away' | 'used_up'

const lastTexts = {
  counted: { you: 'counted_by_you', other: 'counted_by' },
  put_away: { you: 'put_away_by_you', other: 'put_away_by' },
  used_up: { you: 'used_up_by_you', other: 'used_up_by' },
} as const

export const lastDoneTo = ({
  counted_by,
  counted_at,
  added,
  used_up,
}: Pick<Stock, 'counted_by' | 'counted_at' | 'added' | 'used_up'>):
  | (Pick<Touch, 'by' | 'at'> & { how: HowLast })
  | undefined => {
  if (used_up !== null) return { by: used_up.by, at: used_up.at, how: 'used_up' }
  const last = added.findLast(({ amount }) => amount === null || amount > 0)
  if (last !== undefined && (counted_at === null || Date.parse(last.at) >= Date.parse(counted_at))) {
    return { by: last.by, at: last.at, how: 'put_away' }
  }

  return counted_by === null || counted_at === null
    ? undefined
    : { by: counted_by, at: counted_at, how: 'counted' }
}

export const whoDid = (here: Here, stock: Stock): string => {
  const { say } = here
  const last = lastDoneTo(stock)
  if (last === undefined) return say('not_counted_yet')
  const when = momentOf(last.at, here)
  const { you, other } = lastTexts[last.how]

  return isMe(here, last.by) ? say(you, { when }) : say(other, { who: last.by.name, when })
}

const plainDeeds: Partial<Record<Did['did'], TextKey>> = {
  used_up: 'did_used_up',
  removed: 'did_removed',
  counted: 'did_counted_plain',
  put_away: 'did_put_in',
  moved: 'did_moved',
  details: 'did_thing_details',
  added: 'did_added_plain',
  commented: 'did_commented_gone',
  kept: 'did_kept',
  kept_there: 'did_kept',
}

export const deedOfThing = (
  here: Here,
  pantry: ShownPantry,
  { by, did, amount = null, unit = null, text = null, place_id = null }: Did,
  name: string,
): string => {
  const { say } = here
  const about = { who: whoIs(here, by), name, place: placeName(pantry, place_id, say) }
  if (did === 'commented' && text !== null) return say('did_commented', { ...about, text })
  const how_much = amount === null ? '' : amountIn(here, pantry.household_id, [{ amount, unit }])
  if (how_much !== '' && did === 'counted') return say('did_counted', { ...about, amount: how_much })
  if (how_much !== '' && did === 'put_away') return say('did_put_in_amount', { ...about, amount: how_much })

  return say(plainDeeds[did] ?? 'did_other', about)
}

export const findIn = ({ things }: ShownPantry, id: string): Thing | undefined =>
  things.find((thing) => hasId(thing, id))

export const howMany = (count: number, say: Say): string =>
  count === 0 ? say('things_none') : count === 1 ? say('things_one') : say('things_many', { count })
