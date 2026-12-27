import type { Lang } from './lang.ts'
import type { Measures, Quantity } from './types.ts'
import type { Unit } from './units.ts'

import { findUnit, unitLabel } from './units.ts'

export interface Showing {
  lang: Lang
  measures: Measures
}

interface Range {
  id: string
  from: number
  below: number
}

const kitchenRanges: readonly Range[] = [
  { id: 'kg', from: 1, below: Infinity },
  { id: 'hg', from: 1, below: 10 },
  { id: 'g', from: 0, below: 1000 },
  { id: 'l', from: 1, below: Infinity },
  { id: 'dl', from: 1 / 2, below: 10 },
  { id: 'msk', from: 1, below: 7 },
  { id: 'tsk', from: 1 / 2, below: 7 },
  { id: 'krm', from: 0, below: 7 },
  { id: 'cl', from: 1, below: 100 },
  { id: 'ml', from: 0, below: 1000 },
]

const natural: Record<Measures, Record<'weight' | 'volume', readonly string[]>> = {
  kitchen: { weight: ['kg', 'g'], volume: ['l', 'dl', 'msk', 'tsk', 'krm'] },
  metric: { weight: ['kg', 'g'], volume: ['l', 'ml'] },
}

const CLOSE = 1e-6

const fractions: readonly (readonly [number, string])[] = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
]

const inFractions = new Set<string | null>(['krm', 'tsk', 'msk', 'dl', 'tsp', 'tbsp', 'cup'])
const isDecimal = (unit: Unit | undefined): boolean =>
  unit !== undefined && unit.kind !== 'count' && !inFractions.has(unit.id)

const asFraction = (amount: number): string | undefined => {
  const whole = Math.floor(amount + CLOSE)
  const part = fractions.find(([size]) => Math.abs(amount - whole - size) < 0.005)?.[1]
  if (part === undefined || (whole === 0 && part === '')) return undefined

  return whole === 0 ? part : `${whole}${part}`
}

const fits = (amount: number, id: string): boolean => {
  const range = kitchenRanges.find((one) => one.id === id)

  return range === undefined || (amount >= range.from - CLOSE && amount < range.below - CLOSE)
}

const inGoodUnit = (amount: number, unit: Unit, measures: Measures): Quantity => {
  const own = { amount, unit: unit.id }
  if (unit.kind === 'count' || amount <= 0) return own

  const choices = natural[measures][unit.kind]
  const isWell =
    fits(amount, unit.id) || (inFractions.has(unit.id) && amount < 1 && asFraction(amount) !== undefined)
  if (isWell && (measures === 'kitchen' || choices.includes(unit.id))) return own

  const size = amount * unit.grams_or_ml

  return (
    choices
      .flatMap((id) => findUnit(id) ?? [])
      .map((choice) => ({ amount: size / choice.grams_or_ml, unit: choice.id }))
      .find((choice) => fits(choice.amount, choice.unit)) ?? own
  )
}

const asDecimal = (amount: number, lang: Lang): string => {
  const digits = amount >= 100 ? 0 : amount >= 10 ? 1 : 2
  const text = String(Number(amount.toFixed(digits)))

  return lang === 'sv' ? text.replace('.', ',') : text
}

export const showNumber = (amount: number, unit: string | null, lang: Lang): string =>
  (isDecimal(unit === null ? undefined : findUnit(unit)) ? undefined : asFraction(amount)) ??
  asDecimal(amount, lang)

export const showQuantity = ({ amount, unit }: Quantity, { lang, measures }: Showing): string => {
  const known = unit === null ? undefined : findUnit(unit)
  const good = known === undefined ? { amount, unit } : inGoodUnit(amount, known, measures)

  return [showNumber(good.amount, good.unit, lang), unitLabel(good.unit, good.amount, lang)]
    .filter((part) => part !== '')
    .join(' ')
}

export const showQuantities = (quantities: readonly Quantity[], showing: Showing): string =>
  quantities.map((quantity) => showQuantity(quantity, showing)).join(' + ')
