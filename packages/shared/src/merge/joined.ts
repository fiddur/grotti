import type { Item, ItemPart, Quantity } from '../types.ts'
import type { AtHomeForItem } from './items.ts'

import { withTotals } from './items.ts'

export type JoinedRow = Pick<Item, 'id' | 'parts' | 'to_buy'>

const isTotal = ({ kind }: ItemPart): boolean => kind === 'total'

const isNeed = ({ kind }: ItemPart): boolean => kind === 'need'

const besideOthers = (part: ItemPart): ItemPart => (isTotal(part) ? { ...part, kind: 'added' } : part)

const withoutAmount = (part: ItemPart): ItemPart => ({ ...part, amount: null, unit: null })

const asLeftNow = ({ id, parts, to_buy }: JoinedRow): ItemPart[] => {
  const [last] = parts.filter(isNeed).toReversed()
  const left = to_buy.map((quantity, at) => ({ ...quantity, id: `${id}-left-${at}` }))

  return [
    ...parts.filter(isNeed),
    ...parts.filter(({ kind }) => kind === 'recipe').map(withoutAmount),
    ...(last === undefined ? [] : left.map((one) => ({ ...last, ...one, kind: 'added' as const }))),
  ]
}

export const joinedParts = (one: JoinedRow, other: JoinedRow): ItemPart[] => {
  const all = [...one.parts, ...other.parts]
  if (one.parts.some(isTotal) && other.parts.some(isTotal)) {
    return [...one.parts, ...other.parts.map(besideOthers)]
  }

  const [written, open] = one.parts.some(isTotal) ? [one, other] : [other, one]
  if (!written.parts.some(isTotal) || !open.parts.some(isNeed)) return all

  return written.parts.some(isNeed) ? [...written.parts, ...asLeftNow(open)] : all.map(besideOthers)
}

export const toBuyOfBoth = (one: Item, other: Item, home: AtHomeForItem): Quantity[] =>
  withTotals({ ...one, parts: joinedParts(one, other), bought: [...one.bought, ...other.bought] }, home)
    .to_buy
