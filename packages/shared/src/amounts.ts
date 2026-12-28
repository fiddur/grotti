import type { Item, Quantity, Stock } from './types.ts'
import type { Unit } from './units.ts'

import { findUnit, unitKey, units } from './units.ts'

export type Density = number | null

type Part = Pick<Item['parts'][number], 'kind' | 'amount' | 'unit'>
export type Purchase = Pick<Item['bought'][number], 'amount' | 'unit'>
export type AtHome = Pick<Stock, 'level' | 'amounts'>

interface Sum {
  key: string
  amount: number
  unit: string | null
  size: number
}

const PIECES = 'st'
const ROUNDED_AWAY = 0.01
const foreign = ['tsp', 'tbsp', 'floz', 'cup', 'oz', 'lb']

export const tidy = (amount: number): number => Number(amount.toFixed(6)) + 0

const sumOf = (amounts: readonly number[]): number =>
  amounts.toSorted((one, other) => one - other).reduce((sum, amount) => sum + amount, 0)

const largest = (found: readonly Unit[]): Unit | undefined => {
  const metric = found.filter(({ id }) => !foreign.includes(id))
  const among = metric.length === 0 ? found : metric

  return units
    .filter((unit) => among.includes(unit))
    .reduce<Unit | undefined>(
      (best, unit) => (best === undefined || unit.grams_or_ml > best.grams_or_ml ? unit : best),
      undefined,
    )
}

interface Measured {
  unit: Unit
  amount: number
}

const inGrams = ({ unit, amount }: Measured, grams_per_dl: number): number =>
  amount * unit.grams_or_ml * (unit.kind === 'volume' ? grams_per_dl / 100 : 1)

const isKind =
  (kind: Unit['kind']) =>
  ({ unit }: Measured): boolean =>
    unit.kind === kind

const sumInOneUnit = (key: string, found: readonly Measured[], factor: (unit: Unit) => number): Sum[] => {
  const unit = largest(found.map((one) => one.unit))
  if (unit === undefined) return []
  const amount = sumOf(found.map((one) => one.amount * factor(one.unit))) / unit.grams_or_ml

  return [{ key, amount, unit: unit.id, size: unit.grams_or_ml }]
}

const sumMeasures = (measured: readonly Measured[], grams_per_dl: Density): Sum[] => {
  const weights = measured.filter(isKind('weight'))
  const volumes = measured.filter(isKind('volume'))
  if (weights.length === 0 || volumes.length === 0 || grams_per_dl === null) {
    return [
      ...sumInOneUnit('weight', weights, (unit) => unit.grams_or_ml),
      ...sumInOneUnit('volume', volumes, (unit) => unit.grams_or_ml),
    ]
  }

  const grams = (some: readonly Measured[]) => sumOf(some.map((one) => inGrams(one, grams_per_dl)))
  const as = tidy(grams(volumes)) > tidy(grams(weights)) ? 'volume' : 'weight'
  const unit = largest((as === 'volume' ? volumes : weights).map((one) => one.unit))
  if (unit === undefined) return []

  return [
    {
      key: as,
      amount: grams(measured) / inGrams({ unit, amount: 1 }, grams_per_dl),
      unit: unit.id,
      size: unit.grams_or_ml,
    },
  ]
}

const spellingOf = (texts: readonly string[]): string | null => {
  const [text] = texts.map((one) => one.trim()).toSorted((one, other) => (one < other ? -1 : 1))

  return text === undefined ? null : (findUnit(text)?.id ?? text)
}

const sums = (quantities: readonly Quantity[], density: Density): Sum[] => {
  const known = quantities.map(({ amount, unit }) => ({
    amount,
    key: unitKey(unit) ?? PIECES,
    text: unitKey(unit) === null ? null : unit,
    unit: unit === null ? undefined : findUnit(unit),
  }))
  const measured = known.flatMap(({ amount, unit }) =>
    unit === undefined || unit.kind === 'count' ? [] : [{ amount, unit }],
  )
  const counted = known.filter(({ unit }) => unit === undefined || unit.kind === 'count')
  const keys = [...new Set(counted.map(({ key }) => key))].toSorted((one, other) =>
    one === PIECES ? -1 : other === PIECES ? 1 : one < other ? -1 : 1,
  )

  return [
    ...sumMeasures(measured, density !== null && density > 0 ? density : null),
    ...keys.map((key) => {
      const same = counted.filter((one) => one.key === key)

      return {
        key,
        amount: sumOf(same.map(({ amount }) => amount)),
        unit: spellingOf(same.flatMap(({ text }) => text ?? [])),
        size: 1,
      }
    }),
  ]
}

const asQuantities = (found: readonly Sum[]): Quantity[] =>
  found.map(({ amount, unit }) => ({ amount: tidy(amount), unit }))

export const addUp = (quantities: readonly Quantity[], grams_per_dl: Density): Quantity[] =>
  asQuantities(sums(quantities, grams_per_dl))

const inUnitOf = (goal: Sum, other: Sum, grams_per_dl: Density): number => {
  if (goal.key === other.key) return (other.amount * other.size) / goal.size
  if (grams_per_dl === null || grams_per_dl <= 0) return 0
  if (goal.key === 'weight' && other.key === 'volume') {
    return (other.amount * other.size * grams_per_dl) / 100 / goal.size
  }

  return goal.key === 'volume' && other.key === 'weight'
    ? (other.amount * other.size * 100) / grams_per_dl / goal.size
    : 0
}

interface Covered {
  need: Sum
  have: number
  left: number
}

const cover = (needed: readonly Quantity[], there: readonly Quantity[], grams_per_dl: Density): Covered[] => {
  const found = sums(there, grams_per_dl)

  return sums(needed, grams_per_dl).map((need) => {
    const have = Math.max(0, sumOf(found.map((other) => inUnitOf(need, other, grams_per_dl))))
    const left = need.amount - have

    return { need, have, left: left <= need.amount * ROUNDED_AWAY ? 0 : left }
  })
}

const leftOf = (covered: readonly Covered[]): Quantity[] =>
  asQuantities(covered.map(({ need, left }) => ({ ...need, amount: left }))).filter(
    ({ amount }) => amount > 0,
  )

export const takeAway = (
  needed: readonly Quantity[],
  there: readonly Quantity[],
  grams_per_dl: Density,
): Quantity[] => leftOf(cover(needed, there, grams_per_dl))

const quantityOf = ({ amount, unit }: Purchase): Quantity[] => (amount === null ? [] : [{ amount, unit }])

const isSome = ({ amount }: Quantity): boolean => amount > 0

const countedAtHome = (stock: readonly AtHome[], grams_per_dl: Density): Quantity[] =>
  stock
    .filter(({ level }) => level === 'some')
    .flatMap(({ amounts }) => sums(amounts, grams_per_dl))
    .filter(isSome)

const isPlenty = (stock: readonly AtHome[]): boolean => stock.some(({ level }) => level === 'plenty')

export interface ToBuy {
  total: Quantity[]
  to_buy: Quantity[]
  enough: boolean
}

export interface OnTheList {
  parts: readonly Part[]
  bought: readonly Purchase[]
  stock: readonly AtHome[]
  grams_per_dl: Density
}

const leftOfNeeds = ({ bought, stock, grams_per_dl }: OnTheList, needs: readonly Part[]) => {
  const nothing = { quantities: [], covered: true }
  if (isPlenty(stock) || bought.some(({ amount }) => amount === null)) return nothing

  const there = [...bought.flatMap(quantityOf).filter(isSome), ...countedAtHome(stock, grams_per_dl)]
  const needed = needs.flatMap(quantityOf)
  if (needed.length === 0) return { quantities: [], covered: there.length > 0 }

  const quantities = takeAway(needed, there, grams_per_dl)

  return { quantities, covered: quantities.length === 0 }
}

export interface NeedToSettle extends Purchase {
  bought: readonly Purchase[]
}

export const leftOfEachNeed = (
  needs: readonly NeedToSettle[],
  { stock, grams_per_dl }: Pick<OnTheList, 'stock' | 'grams_per_dl'>,
): Purchase[][] => {
  const bought = needs.flatMap((need) => need.bought)
  if (isPlenty(stock) || bought.some(({ amount }) => amount === null)) return needs.map(() => [])

  const own = needs.map((need) => ({ needed: quantityOf(need), have: need.bought.flatMap(quantityOf) }))
  const over = own.flatMap(({ needed, have }) => takeAway(have, needed, grams_per_dl))
  const there = [...countedAtHome(stock, grams_per_dl), ...over]
  if (own.every(({ needed }) => needed.length === 0)) {
    return needs.map(() => (there.length > 0 ? [] : [{ amount: null, unit: null }]))
  }

  return own.reduce<{ left: Quantity[][]; there: Quantity[] }>(
    (so_far, { needed, have }) => {
      const missing = takeAway(needed, have, grams_per_dl)

      return {
        left: [...so_far.left, takeAway(missing, so_far.there, grams_per_dl)],
        there: takeAway(so_far.there, missing, grams_per_dl),
      }
    },
    { left: [], there },
  ).left
}

const countsFor = (
  needs: readonly Purchase[],
  { amount, unit }: Purchase,
  grams_per_dl: Density,
): boolean => {
  if (amount === null) return false
  const needed = needs.flatMap(quantityOf)

  return (
    amount === 0 ||
    needed.length === 0 ||
    cover(needed, [{ amount, unit }], grams_per_dl).some(({ have }) => have > 0)
  )
}

export const needsToSettle = (
  needs: readonly Purchase[],
  put: readonly Purchase[],
  grams_per_dl: Density,
): boolean[] => {
  const isAllCounted = put.every((one) => countsFor(needs, one, grams_per_dl))

  return needs.map((need) => !isAllCounted || !put.some((one) => countsFor([need], one, grams_per_dl)))
}

export const whatToBuy = (item: OnTheList): ToBuy => {
  const { grams_per_dl } = item
  const isWritten = item.parts.some(({ kind }) => kind === 'total')
  const parts = isWritten ? item.parts.filter(({ kind }) => kind !== 'need') : item.parts
  const needs = parts.filter(({ kind }) => kind === 'need')
  const others = parts.filter(({ kind }) => kind !== 'need')
  const left = leftOfNeeds(item, needs)

  return {
    total: addUp(parts.flatMap(quantityOf), grams_per_dl),
    to_buy: addUp([...others.flatMap(quantityOf), ...left.quantities], grams_per_dl),
    enough: needs.length > 0 && others.length === 0 && left.covered,
  }
}

export type HomeState =
  | { state: 'always' | 'enough' | 'some'; to_buy: null }
  | { state: 'short'; to_buy: Quantity }
  | { state: 'missing'; to_buy: Quantity | null }

export interface Wanted {
  needed: Quantity | null
  stock: readonly AtHome[]
  grams_per_dl: Density
  always_at_home: boolean
}

const missing = (needed: Quantity | null): HomeState => {
  const [to_buy = null] = needed === null ? [] : addUp([needed], null)

  return { state: 'missing', to_buy }
}

export const compareWithHome = ({ needed, stock, grams_per_dl, always_at_home }: Wanted): HomeState => {
  if (always_at_home) return { state: 'always', to_buy: null }
  if (isPlenty(stock) || needed?.amount === 0) return { state: 'enough', to_buy: null }

  const counted = countedAtHome(stock, grams_per_dl)
  if (needed === null && counted.length > 0) return { state: 'enough', to_buy: null }

  const covered = needed === null ? [] : cover([needed], counted, grams_per_dl)
  if (covered.some(({ have }) => have > 0)) {
    const [short] = leftOf(covered)

    return short === undefined ? { state: 'enough', to_buy: null } : { state: 'short', to_buy: short }
  }

  const isThere =
    counted.length > 0 || stock.some(({ level, amounts }) => level === 'some' && amounts.length === 0)

  return isThere ? { state: 'some', to_buy: null } : missing(needed)
}

const isPartlyThere = ({ state }: HomeState): boolean => state === 'enough' || state === 'short'

export const compareRowsWithHome = (
  rows: readonly (Quantity | null)[],
  { stock, grams_per_dl, always_at_home }: Omit<Wanted, 'needed'>,
): HomeState[] => {
  const others = stock.filter(({ level, amounts }) => level !== 'some' || amounts.length === 0)
  const compare = (needed: Quantity | null, held: readonly AtHome[]) =>
    compareWithHome({ needed, stock: held, grams_per_dl, always_at_home })

  return rows.reduce<{ found: HomeState[]; left: Quantity[] }>(
    ({ found, left }, needed) => {
      const whole = compare(needed, stock)
      if (needed === null || !isPartlyThere(whole)) return { found: [...found, whole], left }

      const [to_buy] = addUp([needed], null)
      const own = compare(needed, [...others, { level: left.length === 0 ? 'out' : 'some', amounts: left }])
      const isUsedUp = !isPartlyThere(own) && to_buy !== undefined

      return {
        found: [...found, isUsedUp ? { state: 'short', to_buy } : own],
        left: takeAway(left, [needed], grams_per_dl),
      }
    },
    { found: [], left: countedAtHome(stock, grams_per_dl) },
  ).found
}
