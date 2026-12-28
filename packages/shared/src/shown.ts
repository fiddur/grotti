import type { Lang } from './lang.ts'
import type { Measures, Quantity } from './types.ts'
import type { Unit } from './units.ts'

import { tidy } from './amounts.ts'
import { langs } from './lang.ts'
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

const ranges: readonly Range[] = [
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

const rounded = (amount: number): number => Number(amount.toFixed(amount >= 100 ? 0 : amount >= 10 ? 1 : 2))

const fits = (amount: number, id: string): boolean => {
  const range = ranges.find((one) => one.id === id)

  return range === undefined || (rounded(amount) >= range.from && rounded(amount) < range.below)
}

const isEasy = ({ amount, unit }: Quantity): boolean =>
  !inFractions.has(unit) ||
  asFraction(amount) !== undefined ||
  (unit === 'dl' && Number.isInteger(tidy(amount * 10)))

const inGoodUnit = (amount: number, unit: Unit, measures: Measures): Quantity => {
  const own = { amount, unit: unit.id }
  if (unit.kind === 'count' || amount <= 0) return own

  const choices = natural[measures][unit.kind]
  const isWell =
    fits(amount, unit.id) || (inFractions.has(unit.id) && amount < 1 && asFraction(amount) !== undefined)
  if (isWell && (measures === 'kitchen' || choices.includes(unit.id))) return own

  const better = choices
    .flatMap((id) => findUnit(id) ?? [])
    .map((choice) => ({ amount: (amount * unit.grams_or_ml) / choice.grams_or_ml, unit: choice.id }))
    .find((choice) => fits(choice.amount, choice.unit))

  return better !== undefined && isEasy(better) ? better : own
}

const decimalSigns = new Map(
  langs.map((lang) => [
    lang,
    new Intl.NumberFormat(lang).formatToParts(1 / 2).find(({ type }) => type === 'decimal')?.value,
  ]),
)

const asDecimal = (amount: number, lang: Lang): string =>
  String(rounded(amount)).replace('.', decimalSigns.get(lang) ?? '.')

export const showNumber = (amount: number, unit: string | null, lang: Lang): string => {
  const known = unit === null ? undefined : findUnit(unit)
  const size = Math.abs(amount)
  const text = (isDecimal(known) ? undefined : asFraction(size)) ?? asDecimal(size, lang)

  return amount < 0 && text !== '0' ? `-${text}` : text
}

export const showQuantity = (quantity: Quantity, { lang, measures }: Showing): string => {
  const size = Math.abs(quantity.amount)
  const known = quantity.unit === null ? undefined : findUnit(quantity.unit)
  const { amount, unit } =
    known === undefined ? { ...quantity, amount: size } : inGoodUnit(size, known, measures)

  return [
    showNumber(quantity.amount < 0 ? -amount : amount, unit, lang),
    unitLabel(unit, rounded(amount), lang),
  ]
    .filter((part) => part !== '')
    .join(' ')
}

export const showQuantities = (quantities: readonly Quantity[], showing: Showing): string =>
  quantities.map((quantity) => showQuantity(quantity, showing)).join(' + ')
