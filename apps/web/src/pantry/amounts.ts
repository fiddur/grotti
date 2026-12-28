import type { Quantity, Thing } from '@grotti/shared'

import { nameKey, namesBeside, readQuantity } from '@grotti/shared'

export const readAmount = (text: string): Quantity | null | undefined =>
  text.trim() === '' ? null : readQuantity(text)

export const readAmounts = (text: string): Quantity[] | undefined => {
  if (text.trim() === '') return []
  const all = text.split('+').map((one) => readQuantity(one))

  return all.every((one) => one !== undefined) ? all : undefined
}

export const amountInput = (quantity: Quantity | null): { amount?: number; unit?: string } =>
  quantity === null
    ? {}
    : { amount: quantity.amount, ...(quantity.unit === null ? {} : { unit: quantity.unit }) }

export const countInput = (quantity: Quantity | null) =>
  quantity?.amount === 0 ? { level: 'out' as const } : { level: 'some' as const, ...amountInput(quantity) }

export const thingNamed = (things: readonly Thing[], name: string): Thing | undefined => {
  const key = nameKey(name)
  if (key === '') return undefined

  return (
    things.find((thing) => nameKey(thing.name) === key) ??
    things.find((thing) => namesBeside(thing).some((other) => nameKey(other) === key))
  )
}
