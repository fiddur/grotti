import type { Author, Item, LangName, Made, Purchase, Stock, Thing, Tick } from '@grotti/shared'

import {
  addUp,
  compareTimes,
  emptied,
  isLabelField,
  isThere,
  joinedParts,
  langNameField,
  nameKey,
  namesBeside,
  usedUpIn,
  withFormerNames,
  withLevels,
  withNames,
} from '@grotti/shared'

export interface Sides<Row> {
  one: Row
  other: Row
}

export const isGone = ({ removed }: Pick<Item | Thing, 'removed'>): boolean => removed !== null

const withNeedsOnly = (item: Item): Item => ({
  ...item,
  parts: item.parts.filter(({ kind }) => kind === 'need'),
  to_buy: [],
})

const whenBoth = (sides: Sides<Item>, ticksOf: (side: Item) => Tick[]): Tick[] => {
  const there = [sides.other, sides.one].filter((side) => !isGone(side)).map(ticksOf)

  return there.some((ticks) => ticks.length === 0)
    ? []
    : [...new Map(there.flat().map((tick) => [tick.by.id, tick])).values()]
}

export type OnList = Pick<Item, 'parts' | 'ticks'> & { next_time: Tick[] }

export const nextTimesOf = ({ next_time = [] }: Item): Tick[] => next_time

export const onListOfBoth = ({ one, other }: Sides<Item>): OnList => {
  const [first, second] = [one, other].map((side) => (isGone(side) ? withNeedsOnly(side) : side))

  return {
    parts: first === undefined || second === undefined ? [] : joinedParts(first, second),
    ticks: whenBoth({ one, other }, ({ ticks }) => ticks),
    next_time: whenBoth({ one, other }, nextTimesOf),
  }
}

const idsOfBoth = ({ one, other }: Sides<Item | Thing>): string[] =>
  [...one.also_ids, other.id, ...other.also_ids].toSorted()

const labelsOfBoth = (item: Item, other: Item): Pick<Item, 'label_ids' | 'written'> => {
  const isLater = (field: string, at: string): boolean => {
    const own = item.written[field]

    return own === undefined || compareTimes(own, at) < 0
  }
  const theirs = Object.entries(other.written).filter(
    ([field, at]) => isLabelField(field) && isLater(field, at),
  )

  return {
    label_ids: [...new Set([...(item.label_ids ?? []), ...(other.label_ids ?? [])])].toSorted(),
    written: { ...item.written, ...Object.fromEntries(theirs) },
  }
}

export const joinedItem = (item: Item, other: Item, made: Made): Item => {
  const sides = { one: item, other }
  const { label_ids, written } = labelsOfBoth(item, other)

  return {
    ...item,
    ...onListOfBoth(sides),
    label_ids,
    seq: made.seq,
    section_id: item.section_id ?? other.section_id,
    comments: [...item.comments, ...other.comments],
    kept: null,
    also_ids: idsOfBoth(sides),
    touches: [...item.touches, ...other.touches],
    removals: [],
    written: { ...written, name: made.at },
  }
}

const levels = ['plenty', 'some', 'out', 'not_counted'] as const

interface Done {
  by: Author
  at: string
}

const lastDoneTo = (stocks: readonly Stock[]): Done | undefined =>
  stocks
    .flatMap(({ counted_by, counted_at, added }) => [
      ...(counted_by === null || counted_at === null ? [] : [{ by: counted_by, at: counted_at }]),
      ...added.map(({ by, at }) => ({ by, at })),
    ])
    .toSorted((one, other) => Date.parse(one.at) - Date.parse(other.at))
    .at(-1)

export const withoutUsedUp =
  (thing: Thing) =>
  (stock: Stock): Stock => {
    const used_up = usedUpIn(thing, stock.place_id)

    return used_up === null ? stock : { ...emptied(stock, used_up), used_up: null }
  }

const isFirst = (part: string, at: number, parts: readonly string[]): boolean =>
  parts.findIndex((earlier) => nameKey(earlier) === nameKey(part)) === at

const spotOfAll = (stocks: readonly Stock[]): Pick<Stock, 'spot' | 'spot_at'> => ({
  spot: stocks
    .flatMap(({ spot }) => spot.split(','))
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .filter(isFirst)
    .join(', '),
  spot_at:
    stocks
      .flatMap(({ spot_at }) => spot_at ?? [])
      .toSorted((first, second) => Date.parse(first) - Date.parse(second))
      .at(-1) ?? null,
})

const amountsOfBoth = (both: readonly Stock[], grams_per_dl: number | null): Purchase[] => {
  const some = both.filter(({ level }) => level === 'some')
  const known = addUp(
    some.flatMap(({ amounts }) => amounts),
    grams_per_dl,
  )

  return some.some(({ amounts }) => amounts.length === 0) ? [...known, { amount: null, unit: null }] : known
}

const inOnePlace = (one: Stock, other: Stock, id: string, grams_per_dl: number | null): Stock => {
  const both = [one, other]
  const last = lastDoneTo(both)
  const told = both.some(isThere) ? both.filter(isThere) : both
  const level = levels.find((wanted) => told.some((stock) => stock.level === wanted)) ?? 'not_counted'
  const [first, ...rest] = level === 'some' ? amountsOfBoth(both, grams_per_dl) : []

  return {
    ...one,
    counted_level: level,
    counted_amount: first?.amount ?? null,
    counted_unit: first?.unit ?? null,
    counted_by: last?.by ?? null,
    counted_at: last?.at ?? null,
    added:
      last === undefined ? [] : rest.map((quantity, at) => ({ id: `${id}-${at}`, ...last, ...quantity })),
    ...spotOfAll(told),
  }
}

const densityOfBoth = ({ one, other }: Sides<Thing>): number | null => one.grams_per_dl ?? other.grams_per_dl

export const stockOfBoth = (sides: Sides<Thing>): Stock[] => {
  const { one, other } = sides
  const stockOf = (side: Thing): Stock[] => (isGone(side) ? [] : side.stock.map(withoutUsedUp(side)))
  const theirs = new Map(stockOf(other).map((stock) => [stock.place_id, stock]))
  const own = stockOf(one)
  const isOwn = new Set(own.map(({ place_id }) => place_id))

  return [
    ...own.map((stock) => {
      const there = theirs.get(stock.place_id)

      return there === undefined
        ? stock
        : inOnePlace(stock, there, `${other.id}-in-${stock.place_id ?? ''}`, densityOfBoth(sides))
    }),
    ...[...theirs.values()].filter(({ place_id }) => !isOwn.has(place_id)),
  ]
}

const langNamesOfBoth = ({ lang_names: own = [] }: Thing, { lang_names: theirs = [] }: Thing): LangName[] =>
  [...own, ...theirs.filter(({ lang }) => !own.some((one) => one.lang === lang))].toSorted((one, other) =>
    one.lang < other.lang ? -1 : 1,
  )

const namesOfBoth = ({ one, other }: Sides<Thing>): Required<Pick<Thing, 'other_names' | 'lang_names'>> => {
  const lang_names = langNamesOfBoth(one, other)
  const inLang = new Set(lang_names.map(({ name }) => nameKey(name)))
  const theirs = [other.name, ...namesBeside(other)].filter((name) => !inLang.has(nameKey(name)))

  return { other_names: withNames(one, theirs), lang_names }
}

export const joinedThing = (thing: Thing, other: Thing, made: Made): Thing => {
  const sides = { one: thing, other }
  const names = namesOfBoth(sides)
  const fields = ['name', 'other_names', ...names.lang_names.map(langNameField)]

  const joined = {
    ...thing,
    ...names,
    seq: made.seq,
    note: [...new Set([thing.note, other.note])].filter((note) => note !== '').join('\n'),
    section_id: thing.section_id ?? other.section_id,
    usual_place_id: thing.usual_place_id ?? other.usual_place_id,
    skips_pantry: thing.skips_pantry || other.skips_pantry,
    always_at_home: thing.always_at_home || other.always_at_home,
    grams_per_dl: densityOfBoth(sides),
    stock: stockOfBoth(sides),
    comments: [...thing.comments, ...other.comments],
    kept: null,
    also_ids: idsOfBoth(sides),
    touches: [...thing.touches, ...other.touches],
    removals: [],
    written: { ...thing.written, ...Object.fromEntries(fields.map((field) => [field, made.at])) },
  }

  return withFormerNames(withLevels(joined), [
    { name: other.name },
    ...(other.lang_names ?? []),
    ...(other.former_names ?? []),
  ])
}
