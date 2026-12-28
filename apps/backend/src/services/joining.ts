import type { Author, Item, ItemPart, LangName, Made, Purchase, Stock, Thing, Tick } from '@grotti/shared'

import { addUp, nameKey, namesBeside, touchOf, withLevels, withTouch } from '@grotti/shared'

import { newId } from '../tokens.ts'

const isTotal = ({ kind }: ItemPart): boolean => kind === 'total'

const isLasting = ({ kind }: ItemPart): boolean => kind === 'recipe' || kind === 'need'

const partsOfBoth = (item: Item, other: Item, { seq, by, at }: Made): ItemPart[] => {
  const all = [...item.parts, ...other.parts]
  if (!all.some(isTotal)) return all
  const [first = { amount: null, unit: null }, ...rest] = addUp([...item.to_buy, ...other.to_buy], null)
  const written = { seq, by, at, label: null, url: null }

  return [
    ...all
      .filter(isLasting)
      .map((part) => (part.kind === 'recipe' ? { ...part, amount: null, unit: null } : part)),
    { ...written, ...first, id: newId(), kind: 'total' },
    ...rest.map((one) => ({ ...written, ...one, id: newId(), kind: 'added' as const })),
  ]
}

const ticksOfBoth = (item: Item, other: Item): Tick[] =>
  item.ticks.length === 0 || other.ticks.length === 0
    ? []
    : [...new Map([...other.ticks, ...item.ticks].map((tick) => [tick.by.id, tick])).values()]

const idsOfBoth = (one: Item | Thing, other: Item | Thing): string[] =>
  [...one.also_ids, other.id, ...other.also_ids].toSorted()

export const joinedItem = (item: Item, other: Item, made: Made): Item => {
  const both = {
    ...item,
    seq: made.seq,
    thing_id: item.thing_id ?? other.thing_id,
    section_id: item.section_id ?? other.section_id,
    parts: partsOfBoth(item, other, made),
    ticks: ticksOfBoth(item, other),
    comments: [...item.comments, ...other.comments],
    also_ids: idsOfBoth(item, other),
    touches: [...item.touches, ...other.touches],
    written: { ...item.written, name: made.at },
  }

  return withTouch(both, made, touchOf(made, 'details'))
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

const withoutUsedUp = (stock: Stock): Stock =>
  stock.used_up === null
    ? stock
    : {
        ...stock,
        counted_level: 'out',
        counted_amount: null,
        counted_unit: null,
        counted_by: stock.used_up.by,
        counted_at: stock.used_up.at,
        added: [],
        used_up: null,
      }

const spotOfBoth = (one: Stock, other: Stock): string =>
  [...new Set([one.spot, other.spot])].filter((spot) => spot !== '').join(', ')

const amountsOfBoth = (both: readonly Stock[], grams_per_dl: number | null): Purchase[] => {
  const some = both.filter(({ level }) => level === 'some')
  const known = addUp(
    some.flatMap(({ amounts }) => amounts),
    grams_per_dl,
  )

  return some.some(({ amounts }) => amounts.length === 0) ? [...known, { amount: null, unit: null }] : known
}

const stockOfBoth = (one: Stock, other: Stock, made: Made, grams_per_dl: number | null): Stock => {
  const both = [withoutUsedUp(one), withoutUsedUp(other)]
  const last = lastDoneTo(both)
  const level = levels.find((wanted) => both.some((stock) => stock.level === wanted)) ?? 'not_counted'
  const [first, ...rest] = level === 'some' ? amountsOfBoth(both, grams_per_dl) : []

  return {
    ...one,
    counted_level: level,
    counted_amount: first?.amount ?? null,
    counted_unit: first?.unit ?? null,
    counted_by: last?.by ?? null,
    counted_at: last?.at ?? null,
    added: last === undefined ? [] : rest.map((quantity) => ({ id: newId(), ...last, ...quantity })),
    used_up: null,
    spot: spotOfBoth(one, other),
    spot_at: one.spot_at === null && other.spot_at === null ? null : made.at,
  }
}

const langNamesOfBoth = ({ lang_names: own = [] }: Thing, { lang_names: theirs = [] }: Thing): LangName[] =>
  [...own, ...theirs.filter(({ lang }) => !own.some((one) => one.lang === lang))].toSorted((one, other) =>
    one.lang < other.lang ? -1 : 1,
  )

export const joinedThing = (thing: Thing, other: Thing, made: Made): Thing => {
  const grams_per_dl = thing.grams_per_dl ?? other.grams_per_dl
  const theirs = new Map(other.stock.map((stock) => [stock.place_id, stock]))
  const own = new Set(thing.stock.map(({ place_id }) => place_id))
  const lang_names = langNamesOfBoth(thing, other)
  const known = new Set([thing.name, ...namesBeside({ ...thing, lang_names })].map(nameKey))
  const names = new Map([other.name, ...namesBeside(other)].map((name) => [nameKey(name), name]))
  const both = {
    ...thing,
    seq: made.seq,
    other_names: [
      ...thing.other_names,
      ...[...names].flatMap(([key, name]) => (known.has(key) ? [] : [name])),
    ],
    lang_names,
    note: [...new Set([thing.note, other.note])].filter((note) => note !== '').join('\n'),
    section_id: thing.section_id ?? other.section_id,
    usual_place_id: thing.usual_place_id ?? other.usual_place_id,
    grams_per_dl,
    stock: [
      ...thing.stock.map((stock) => {
        const there = theirs.get(stock.place_id)

        return there === undefined ? stock : stockOfBoth(stock, there, made, grams_per_dl)
      }),
      ...other.stock.filter(({ place_id }) => !own.has(place_id)).map(withoutUsedUp),
    ],
    comments: [...thing.comments, ...other.comments],
    also_ids: idsOfBoth(thing, other),
    touches: [...thing.touches, ...other.touches],
    removals: thing.removals.filter(({ did, place_id }) => did !== 'used_up' || !theirs.has(place_id)),
    written: { ...thing.written, name: made.at, other_names: made.at },
  }

  return withLevels(withTouch(both, made, touchOf(made, 'details')))
}
