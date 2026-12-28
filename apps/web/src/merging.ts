import type { Item, Quantity, Thing } from '@grotti/shared'

import { addUp, nameKey } from '@grotti/shared'

import type { ShownList, ShownPantry } from './copy/shown.ts'

type Named = Pick<Thing, 'id' | 'name' | 'section_id'> & Partial<Pick<Thing, 'other_names'>>

export const MOST_SHOWN = 8

const rank = (one: Named, wanted: string): number => {
  const names = [one.name, ...(one.other_names ?? [])].map(nameKey)
  if (names.some((name) => name.startsWith(wanted))) return 0

  return names.some((name) => name.includes(wanted)) ? 1 : 2
}

export const alike = <One extends Named>(
  all: readonly One[],
  { id, section_id }: Named,
  search: string,
): One[] => {
  const wanted = nameKey(search)
  const isElsewhere = (one: One): number => (section_id !== null && one.section_id === section_id ? 0 : 1)

  return all
    .filter((one) => one.id !== id && rank(one, wanted) < 2)
    .toSorted(
      (one, other) =>
        rank(one, wanted) - rank(other, wanted) ||
        isElsewhere(one) - isElsewhere(other) ||
        one.name.localeCompare(other.name, 'sv'),
    )
}

export const mergeable = ({ items }: ShownList, item: Item): Item[] =>
  items.filter((one) => one.ticks.length > 0 === item.ticks.length > 0)

export const amountsOf = (one: Item, other: Item): Quantity[] => addUp([...one.to_buy, ...other.to_buy], null)

export const canRemember = (pantry: ShownPantry | undefined, one: Item, other: Item): boolean => {
  const inPantry = ({ thing_id }: Item) => pantry?.things.find(({ id }) => id === thing_id)?.id
  const [own, theirs] = [inPantry(one), inPantry(other)]

  return own !== theirs
}
