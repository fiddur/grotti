import type { Item } from '@grotti/shared'

import { hasId } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Group } from './groups.ts'

export interface Placed {
  item: Item
  is_gone: boolean
}

export interface PlacedGroup extends Omit<Group, 'items'> {
  rows: Placed[]
}

export const placed = (groups: readonly Group[]): PlacedGroup[] =>
  groups.map(({ items, ...group }) => ({ ...group, rows: items.map((item) => ({ item, is_gone: false })) }))

export const inTheirPlaces = (
  before: readonly PlacedGroup[],
  { items }: Pick<ShownList, 'items'>,
): PlacedGroup[] => {
  const all = before.flatMap(({ rows }) => rows)
  const placeOf = (item: Item) =>
    all.find((row) => row.item.id === item.id) ?? all.find((row) => hasId(item, row.item.id))
  const now = new Map(items.map((item) => [placeOf(item), item]))

  return before.map(({ rows, ...group }) => ({
    ...group,
    rows: rows.map((row) => {
      const item = now.get(row)

      return item === undefined ? { item: row.item, is_gone: true } : { item, is_gone: false }
    }),
  }))
}

const orderOf = (groups: readonly PlacedGroup[]): string[] =>
  groups.flatMap(({ id, rows }) => rows.map(({ item }) => `${id} ${item.id}`))

export const isMoved = (before: readonly PlacedGroup[], after: readonly PlacedGroup[]): boolean => {
  const were = orderOf(before)
  const known = new Set(were)
  const still = orderOf(after).filter((place) => known.has(place))

  return were.length !== still.length || were.some((place, at) => place !== still[at])
}

export const leavingFor = (
  before: readonly PlacedGroup[],
  next: readonly PlacedGroup[],
): ReadonlySet<string> => {
  const placeIn = new Map(next.flatMap(({ id, rows }) => rows.map(({ item }) => [item.id, id])))

  return new Set(
    before.flatMap(({ id, rows }) =>
      rows.flatMap(({ item }) => (placeIn.get(item.id) === id ? [] : [item.id])),
    ),
  )
}

export const isSame = (before: readonly PlacedGroup[], after: readonly PlacedGroup[]): boolean =>
  orderOf(before).join() === orderOf(after).join()

export const isBeside = ({ kind }: Pick<PlacedGroup, 'kind'>): boolean => kind === 'later' || kind === 'cart'

export const isOutOfTheWay = (group: Pick<PlacedGroup, 'kind'>): boolean =>
  group.kind === 'enough' || isBeside(group)

export const hasAnyLeft = (groups: readonly PlacedGroup[]): boolean =>
  groups.some((group) => !isOutOfTheWay(group) && group.rows.length > 0)
