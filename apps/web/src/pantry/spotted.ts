import type { Stock, Thing } from '@grotti/shared'

import { nameKey, spotsHolding, spotsIn } from '@grotti/shared'

import type { ShownPantry } from '../copy/shown.ts'

import { isNamed } from '../lists/suggestions.ts'

export interface Held {
  thing: Thing
  stock: Stock
}

export interface Spotted {
  spot: string
  held: Held[]
}

export const heldIn = (
  things: readonly Thing[],
  place_id: string | null,
  isShown: (stock: Stock) => boolean,
): Held[] =>
  things.flatMap((thing) =>
    thing.stock
      .filter((stock) => stock.place_id === place_id && isShown(stock))
      .map((stock) => ({ thing, stock })),
  )

export const bySpot = (
  things: readonly Thing[],
  place_id: string | null,
  held: readonly Held[],
): Spotted[] => {
  const spots = spotsIn(things, place_id)
  const placed = held.map((one) => ({ one, holding: spotsHolding(one.stock.spot, spots) }))
  const among = (isIn: (holding: readonly string[]) => boolean) =>
    placed.filter(({ holding }) => isIn(holding)).map(({ one }) => one)

  return [
    { spot: '', held: among((holding) => holding.length === 0) },
    ...spots.map((spot) => ({ spot, held: among((holding) => holding.includes(spot)) })),
  ].filter((group) => group.held.length > 0)
}

export const onlyThese = (groups: readonly Spotted[], spots: readonly string[]): Spotted[] =>
  spots.map((spot) => groups.find((group) => group.spot === spot) ?? { spot, held: [] })

export const isSameSpot = (one: string, other: string): boolean => nameKey(one) === nameKey(other)

export const spotToWrite = (
  things: readonly Thing[],
  place_id: string | null,
  written: string,
  seen_in: string,
): { spot?: string } => {
  const holding = spotsHolding(written, spotsIn(things, place_id))

  return seen_in === '' || holding.some((one) => isSameSpot(one, seen_in)) ? {} : { spot: seen_in }
}

export const spotsNamed = (
  { things, places }: Pick<ShownPantry, 'things' | 'places'>,
  wanted: string,
): { place_id: string; spots: string[] }[] =>
  places
    .map(({ id, name }) => ({
      place_id: id,
      spots: spotsIn(things, id).filter(
        (spot) => isNamed(spot, wanted) || isNamed(`${name} ${spot}`, wanted),
      ),
    }))
    .filter(({ spots }) => spots.length > 0)
