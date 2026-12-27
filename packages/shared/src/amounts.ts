import type { Item, Quantity, Stock } from './types.ts'
import type { Unit } from './units.ts'

import { findUnit, unitKey, units } from './units.ts'

export type Density = number | null

type Part = Pick<Item['parts'][number], 'kind' | 'amount' | 'unit'>
type Purchase = Pick<Item['bought'][number], 'amount' | 'unit'>
export type AtHome = Pick<Stock, 'level' | 'amounts'>

interface Sum {
  key: string
  amount: number
  unit: string | null
  size: number
}

const PIECES = 'st'

export const tidy = (amount: number): number => Number(amount.toFixed(6)) + 0

const sumOf = (amounts: readonly number[]): number =>
  amounts.toSorted((one, other) => one - other).reduce((sum, amount) => sum + amount, 0)

const largest = (found: readonly Unit[]): Unit | undefined =>
  units
    .filter((unit) => found.includes(unit))
    .reduce<Unit | undefined>(
      (best, unit) => (best === undefined || unit.grams_or_ml > best.grams_or_ml ? unit : best),
      undefined,
    )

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
  const as = grams(volumes) > grams(weights) ? 'volume' : 'weight'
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

const sums = (quantities: readonly Quantity[], grams_per_dl: Density): Sum[] => {
  const known = quantities.map(({ amount, unit }) => ({
    amount,
    key: unitKey(unit),
    unit: unit === null ? undefined : findUnit(unit),
  }))
  const measured = known.flatMap(({ amount, unit }) =>
    unit === undefined || unit.kind === 'count' ? [] : [{ amount, unit }],
  )
  const counted = known.filter(({ unit }) => unit === undefined || unit.kind === 'count')
  const keys = [...new Set(counted.map(({ key }) => key ?? PIECES))].toSorted((one, other) =>
    one === PIECES ? -1 : other === PIECES ? 1 : one < other ? -1 : 1,
  )

  return [
    ...sumMeasures(measured, grams_per_dl),
    ...keys.map((key) => {
      const same = counted.filter((one) => (one.key ?? PIECES) === key)
      const unit = same.some((one) => one.key !== null) ? key : null

      return { key, amount: sumOf(same.map(({ amount }) => amount)), unit, size: 1 }
    }),
  ]
}

const asQuantities = (found: readonly Sum[]): Quantity[] =>
  found.map(({ amount, unit }) => ({ amount: tidy(amount), unit }))

export const addUp = (quantities: readonly Quantity[], grams_per_dl: Density): Quantity[] =>
  asQuantities(sums(quantities, grams_per_dl))

const inUnitOf = (goal: Sum, other: Sum, grams_per_dl: Density): number => {
  if (goal.key === other.key) return (other.amount * other.size) / goal.size
  if (grams_per_dl === null) return 0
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
}

const cover = (needed: readonly Quantity[], there: readonly Quantity[], grams_per_dl: Density): Covered[] => {
  const found = sums(there, grams_per_dl)

  return sums(needed, grams_per_dl).map((need) => ({
    need,
    have: Math.max(0, sumOf(found.map((other) => inUnitOf(need, other, grams_per_dl)))),
  }))
}

export const takeAway = (
  needed: readonly Quantity[],
  there: readonly Quantity[],
  grams_per_dl: Density,
): Quantity[] =>
  asQuantities(
    cover(needed, there, grams_per_dl).map(({ need, have }) => ({ ...need, amount: need.amount - have })),
  ).filter(({ amount }) => amount > 0)

const quantityOf = ({ amount, unit }: Purchase): Quantity[] => (amount === null ? [] : [{ amount, unit }])

const countedAtHome = (stock: readonly AtHome[], grams_per_dl: Density): Quantity[] =>
  addUp(
    stock.filter(({ level }) => level === 'some').flatMap(({ amounts }) => amounts),
    grams_per_dl,
  ).filter(({ amount }) => amount > 0)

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

  const there = [...bought.flatMap(quantityOf), ...countedAtHome(stock, grams_per_dl)]
  const needed = needs.flatMap(quantityOf)
  if (needed.length === 0) return { quantities: [], covered: there.length > 0 }

  const quantities = takeAway(needed, there, grams_per_dl)

  return { quantities, covered: quantities.length === 0 }
}

export const whatToBuy = (item: OnTheList): ToBuy => {
  const { parts, grams_per_dl } = item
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

export const compareWithHome = ({ needed, stock, grams_per_dl, always_at_home }: Wanted): HomeState => {
  if (always_at_home) return { state: 'always', to_buy: null }
  if (isPlenty(stock)) return { state: 'enough', to_buy: null }

  const counted = countedAtHome(stock, grams_per_dl)
  if (needed === null && counted.length > 0) return { state: 'enough', to_buy: null }

  const [covered] = needed === null ? [] : cover([needed], counted, grams_per_dl)
  if (needed !== null && covered !== undefined && covered.have > 0) {
    const [short] = takeAway([needed], counted, grams_per_dl)

    return short === undefined ? { state: 'enough', to_buy: null } : { state: 'short', to_buy: short }
  }

  const isThere =
    counted.length > 0 || stock.some(({ level, amounts }) => level === 'some' && amounts.length === 0)

  return isThere ? { state: 'some', to_buy: null } : { state: 'missing', to_buy: needed }
}
