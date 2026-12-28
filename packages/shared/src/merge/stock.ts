import type { Author, Quantity, Removal, Stock } from '../types.ts'
import type { Made } from './held.ts'

import { addUp } from '../amounts.ts'
import { isSamePerson } from '../people.ts'
import { compareTimes, winsOver } from './held.ts'

export interface Count {
  level: Stock['level']
  amount: number | null
  unit: string | null
}

export const countedAs = ({
  level,
  amount,
  unit,
}: {
  level: Stock['level']
  amount?: number | undefined
  unit?: string | undefined
}): Count =>
  level === 'some' && amount !== undefined
    ? { level, amount, unit: unit ?? null }
    : { level, amount: null, unit: null }

type Added = Stock['added'][number]

export const emptyStock = (place_id: string | null): Stock => ({
  place_id,
  level: 'not_counted',
  amounts: [],
  counted_amount: null,
  counted_unit: null,
  counted_level: 'not_counted',
  counted_by: null,
  counted_at: null,
  added: [],
  used_up: null,
  spot: '',
  spot_at: null,
})

export const isThere = ({ level, counted_at, spot }: Pick<Stock, 'level' | 'counted_at' | 'spot'>): boolean =>
  level === 'not_counted' ? counted_at !== null || spot !== '' : level !== 'out'

const quantityOf = ({ amount, unit }: { amount: number | null; unit: string | null }): Quantity[] =>
  amount === null ? [] : [{ amount, unit }]

const whatIsThere = (stock: Stock, grams_per_dl: number | null): Pick<Stock, 'level' | 'amounts'> => {
  if (stock.counted_level === 'plenty') return { level: 'plenty', amounts: [] }

  const counted =
    stock.counted_level === 'some' ? { amount: stock.counted_amount, unit: stock.counted_unit } : null
  const all = [...(counted === null ? [] : [counted]), ...stock.added]
  const amounts = all.reduce<Quantity[]>(
    (there, one) => addUp([...there, ...quantityOf(one)], grams_per_dl).filter(({ amount }) => amount > 0),
    [],
  )
  const hasSome = amounts.length > 0 || all.some(({ amount }) => amount === null)

  if (hasSome) return { level: 'some', amounts }

  return { level: stock.counted_level === 'not_counted' ? 'not_counted' : 'out', amounts }
}

const countOf = (stock: Pick<Stock, `counted_${'level' | 'amount' | 'unit' | 'by'}`>): unknown[] => [
  stock.counted_level,
  stock.counted_amount,
  stock.counted_unit,
  stock.counted_by?.id,
]

export const count = (stock: Stock, made: Made, seq: number, { level, amount, unit }: Count): Stock => {
  const counted = {
    counted_level: level,
    counted_amount: level === 'some' ? amount : null,
    counted_unit: level === 'some' && amount !== null ? unit : null,
    counted_by: made.by,
  }
  const isLast =
    stock.counted_at === null ||
    winsOver(made, { seq, at: stock.counted_at }, countOf(counted), countOf(stock))
  if (!isLast) return stock

  return {
    ...stock,
    ...counted,
    counted_at: made.at,
    added: stock.added.filter(({ at }) => compareTimes(at, made.at) > 0),
  }
}

const isCountedBy = ({ counted_by }: Stock, by: Author): boolean =>
  counted_by !== null && isSamePerson(counted_by, by)

export const putIn = (stock: Stock, made: Made, seq: number, added: Added): Stock => {
  const later = stock.counted_at === null ? 1 : compareTimes(made.at, stock.counted_at)
  if (later < 0 || (later === 0 && seq > made.seen && !isCountedBy(stock, made.by))) return stock

  return {
    ...stock,
    added: [...stock.added.filter(({ id }) => id !== added.id), added].toSorted(
      (one, other) => compareTimes(one.at, other.at) || (one.id < other.id ? -1 : 1),
    ),
  }
}

export const setSpot = (stock: Stock, made: Made, seq: number, spot: string | undefined): Stock =>
  spot !== undefined &&
  (stock.spot_at === null || winsOver(made, { seq, at: stock.spot_at }, spot, stock.spot))
    ? { ...stock, spot, spot_at: made.at }
    : stock

export const emptied = (stock: Stock, removal: Removal): Stock =>
  count(stock, removal, Infinity, { level: 'out', amount: null, unit: null })

export const withAmounts = (stock: Stock, grams_per_dl: number | null): Stock => {
  const { used_up } = stock
  const there = whatIsThere(used_up === null ? stock : emptied(stock, used_up), grams_per_dl)

  return { ...stock, ...there, used_up: there.level === 'out' ? used_up : null }
}
