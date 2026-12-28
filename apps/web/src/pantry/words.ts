import type { Item, Say, Stock, TextKey, Thing, Touch } from '@grotti/shared'

import { addUp, hasId, isThere } from '@grotti/shared'

import type { ShownList, ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Did } from '../kept.tsx'

import { isTicked, thingFor } from '../copy/shown.ts'
import { momentOf } from '../dates.ts'
import { amountIn, isMe, nameOf, whoIs } from '../lists/words.ts'

export const pantryOf = ({ pantries }: Pick<Here, 'pantries'>, household_id: string | null | undefined) =>
  pantries.find((pantry) => pantry.household_id === household_id)

export const isAtHome = ({ level }: Pick<Stock, 'level'>): boolean => level === 'some' || level === 'plenty'

export const placeName = ({ places }: ShownPantry, place_id: string | null, say: Say): string =>
  places.find(({ id }) => id === place_id)?.name ?? say('without_place')

const levels = {
  plenty: 'level_plenty',
  some: 'level_some',
  out: 'level_out',
  not_counted: 'level_not_counted',
} as const

export const levelName = (level: Stock['level'], say: Say): string => say(levels[level])

export const howMuch = (
  here: Pick<Here, 'lang' | 'copy' | 'say'>,
  household_id: string,
  { level, amounts }: Pick<Stock, 'level' | 'amounts'>,
): string =>
  level === 'some' && amounts.length > 0 ? amountIn(here, household_id, amounts) : levelName(level, here.say)

export const stockHere = ({ stock }: Thing, { places }: ShownPantry): Stock[] => {
  const order = ({ place_id }: Stock) => {
    const at = places.findIndex(({ id }) => id === place_id)

    return at === -1 ? places.length : at
  }

  return stock.filter(isThere).toSorted((one, other) => order(one) - order(other))
}

export const inTotal = ({
  stock,
  grams_per_dl,
}: Pick<Thing, 'stock' | 'grams_per_dl'>): Pick<Stock, 'level' | 'amounts'> => {
  if (stock.some(({ level }) => level === 'plenty')) return { level: 'plenty', amounts: [] }
  const there = stock.filter(isAtHome)
  if (there.length === 0) {
    return { level: stock.length === 0 || stock.some(isThere) ? 'not_counted' : 'out', amounts: [] }
  }

  return {
    level: 'some',
    amounts: addUp(
      there.flatMap(({ amounts }) => amounts),
      grams_per_dl,
    ),
  }
}

export interface Whereabouts {
  place_id: string | null
  name: string
  spot: string
  how_much: string
}

export const whereabouts = (here: Here, pantry: ShownPantry, thing: Thing): Whereabouts[] => {
  const there = stockHere(thing, pantry)
  const isSaidByAll = (stock: Stock): boolean =>
    there.every(({ level, amounts }) => level === stock.level && amounts.length === 0)
  const isPlain = (stock: Stock): boolean =>
    there.length === 1 || (stock.level === 'some' && stock.amounts.length === 0) || isSaidByAll(stock)

  return there.map((stock) => {
    const { place_id, spot, amounts } = stock
    const how_much = isPlain(stock) ? '' : howMuch(here, pantry.household_id, stock)

    return {
      place_id,
      name: placeName(pantry, place_id, here.say),
      spot,
      how_much: amounts.length === 0 ? how_much.toLowerCase() : how_much,
    }
  })
}

export const whereAll = (here: Here, pantry: ShownPantry, thing: Thing): string =>
  whereabouts(here, pantry, thing)
    .map(({ name, spot, how_much }) => [name, spot, how_much].filter((one) => one !== '').join(' '))
    .join(', ')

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

  return all.reduce((found, { thing_id, list, item }) => {
    const before = found.get(thing_id)
    if (before === undefined) found.set(thing_id, [{ list, item }])
    else before.push({ list, item })

    return found
  }, new Map<string, OnList[]>())
}

type HowLast = 'counted' | 'put_away' | 'used_up'

const lastTexts = {
  counted: { you: 'counted_by_you', other: 'counted_by' },
  put_away: { you: 'put_away_by_you', other: 'put_away_by' },
  used_up: { you: 'used_up_by_you', other: 'used_up_by' },
} as const

export const lastCountOf = ({
  counted_level,
  counted_by,
  counted_at,
}: Pick<Stock, 'counted_level' | 'counted_by' | 'counted_at'>): Pick<Touch, 'by' | 'at'> | undefined =>
  counted_level === 'not_counted' || counted_by === null || counted_at === null
    ? undefined
    : { by: counted_by, at: counted_at }

export const lastDoneTo = (stock: Stock): (Pick<Touch, 'by' | 'at'> & { how: HowLast }) | undefined => {
  const { added, used_up } = stock
  if (used_up !== null) return { by: used_up.by, at: used_up.at, how: 'used_up' }
  const last = added.findLast(({ amount }) => amount === null || amount > 0)
  const count = lastCountOf(stock)
  if (last !== undefined && (count === undefined || Date.parse(last.at) >= Date.parse(count.at))) {
    return { by: last.by, at: last.at, how: 'put_away' }
  }

  return count === undefined ? undefined : { ...count, how: 'counted' }
}

export const whoDid = (here: Here, stock: Stock): string => {
  const { say } = here
  const last = lastDoneTo(stock)
  if (last === undefined) return say('not_counted_yet')
  const when = momentOf(last.at, here)
  const { you, other } = lastTexts[last.how]

  return isMe(here, last.by) ? say(you, { when }) : say(other, { who: nameOf(here, last.by), when })
}

const plainDeeds: Partial<Record<Did['did'], { there: TextKey; nowhere: TextKey }>> = {
  used_up: { there: 'did_used_up', nowhere: 'did_used_up_nowhere' },
  removed: { there: 'did_removed', nowhere: 'did_removed' },
  counted: { there: 'did_counted_plain', nowhere: 'did_counted_plain_nowhere' },
  put_away: { there: 'did_put_in', nowhere: 'did_put_in_nowhere' },
  moved: { there: 'did_moved', nowhere: 'did_moved' },
  details: { there: 'did_thing_details', nowhere: 'did_thing_details' },
  added: { there: 'did_added_plain', nowhere: 'did_added_plain' },
  commented: { there: 'did_commented_gone', nowhere: 'did_commented_gone' },
  kept: { there: 'did_kept', nowhere: 'did_kept' },
  kept_there: { there: 'did_kept', nowhere: 'did_kept' },
}

const deedsWithAmount: Partial<Record<Did['did'], { there: TextKey; nowhere: TextKey }>> = {
  counted: { there: 'did_counted', nowhere: 'did_counted_nowhere' },
  put_away: { there: 'did_put_in_amount', nowhere: 'did_put_in_amount_nowhere' },
}

export const deedOfThing = (
  here: Here,
  pantry: ShownPantry,
  { by, did, amount = null, unit = null, text = null, place_id = null }: Did,
  name: string,
): string => {
  const { say } = here
  const place = pantry.places.find(({ id }) => id === place_id)?.name
  const where = place === undefined ? 'nowhere' : 'there'
  const about = { who: whoIs(here, by), name, place: place ?? '' }
  if (did === 'commented' && text !== null) return say('did_commented', { ...about, text })
  const with_amount = deedsWithAmount[did]?.[where]
  if (with_amount === undefined || amount === null) return say(plainDeeds[did]?.[where] ?? 'did_other', about)

  return say(with_amount, { ...about, amount: amountIn(here, pantry.household_id, [{ amount, unit }]) })
}

export const alsoIn = (pantry: ShownPantry, stocks: readonly Stock[], say: Say): string => {
  const places = pantry.places.filter(({ id }) => stocks.some(({ place_id }) => place_id === id))
  const names = places.map(({ name }) => name).join(', ')
  if (places.length === stocks.length) return say('also_in', { places: names })

  return names === '' ? say('also_nowhere') : say('also_in_and_nowhere', { places: names })
}

export const findIn = ({ things }: ShownPantry, id: string): Thing | undefined =>
  things.find((thing) => hasId(thing, id))

export const howMany = (count: number, say: Say): string =>
  count === 0 ? say('things_none') : say('things_count', { count })
