import type { Stock, Thing } from './types.ts'

import { nameKey } from './names.ts'

const swedish = new Intl.Collator('sv')

const piecesOf = (key: string): string[] => key.match(/[0-9]+|[^0-9]+/g) ?? []

const isNumber = (piece: string): boolean => /^[0-9]/.test(piece)

const compareCodes = (one: string, other: string): number => (one === other ? 0 : one < other ? -1 : 1)

const compareNumbers = (one: string, other: string): number => {
  const [first, second] = [one, other].map((digits) => digits.replace(/^0+(?=[0-9])/, ''))

  return (first?.length ?? 0) - (second?.length ?? 0) || compareCodes(first ?? '', second ?? '')
}

const comparePieces = (one: string, other: string): number =>
  isNumber(one) && isNumber(other) ? compareNumbers(one, other) : swedish.compare(one, other)

export const compareSpots = (one: string, other: string): number => {
  const [first, second] = [nameKey(one), nameKey(other)]
  const others = piecesOf(second)
  const differing = piecesOf(first)
    .slice(0, others.length)
    .map((piece, at) => comparePieces(piece, others[at] ?? ''))
    .find((compared) => compared !== 0)

  return differing ?? (piecesOf(first).length - others.length || compareCodes(first, second))
}

const partsOf = (spot: string): string[] =>
  spot
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')

const isSeveral = (spot: string, keys: ReadonlySet<string>): boolean => {
  const parts = partsOf(spot)

  return parts.length > 1 && parts.every((part) => keys.has(nameKey(part)))
}

const mostWritten = (spellings: readonly string[]): string[] => {
  const times = Map.groupBy(spellings, (spelling) => spelling)

  return [...times]
    .toSorted(([one, first], [other, second]) => second.length - first.length || compareCodes(one, other))
    .slice(0, 1)
    .map(([spelling]) => spelling)
}

export const spotsOf = (written: readonly string[]): string[] => {
  const spots = written.map((spot) => spot.trim()).filter((spot) => spot !== '')
  const keys = new Set(spots.map(nameKey))

  return [
    ...Map.groupBy(
      spots.filter((spot) => !isSeveral(spot, keys)),
      nameKey,
    ).values(),
  ]
    .flatMap(mostWritten)
    .toSorted(compareSpots)
}

export const spotsHolding = (written: string, spots: readonly string[]): string[] => {
  const known = new Map(spots.map((spot) => [nameKey(spot), spot]))
  const own = known.get(nameKey(written))
  if (own !== undefined) return [own]
  const parts = isSeveral(written, new Set(known.keys())) ? partsOf(written) : []

  return [...new Set(parts.flatMap((part) => known.get(nameKey(part)) ?? []))]
}

export const spotsIn = (
  things: readonly { stock: readonly Pick<Stock, 'place_id' | 'spot'>[] }[],
  place_id: string | null,
): string[] =>
  spotsOf(
    things.flatMap(({ stock }) => stock.filter((one) => one.place_id === place_id).map(({ spot }) => spot)),
  )

export const spotIn = ({ stock }: Pick<Thing, 'stock'>, place_id: string | null): string =>
  stock.find((one) => one.place_id === place_id)?.spot ?? ''
