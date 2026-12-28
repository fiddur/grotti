import type { Item, Quantity, Thing } from '@grotti/shared'

import { addUp, nameKey, namesBeside } from '@grotti/shared'

import type { ShownList, ShownPantry } from './copy/shown.ts'

type Named = Pick<Thing, 'id' | 'name' | 'section_id'> & Partial<Pick<Thing, 'other_names' | 'lang_names'>>

export const MOST_WITHOUT_SEARCH = 6

const LEAST_ALIKE = 3

const namesOf = (named: Named): string[] => [named.name, ...namesBeside(named)].map(nameKey)

const longestInBoth = (one: string, other: string): number => {
  const isInBoth = (from: number, length: number) =>
    from + length <= one.length && other.includes(one.slice(from, from + length))
  const longestFrom = (from: number, length: number): number =>
    isInBoth(from, length + 1) ? longestFrom(from, length + 1) : length

  return Array.from(one).reduce((longest, _, from) => longestFrom(from, longest), 0)
}

const likeness = (one: Named, other: Named): number => {
  const longest = Math.max(
    ...namesOf(one).flatMap((name) => namesOf(other).map((other_name) => longestInBoth(name, other_name))),
  )

  return longest < LEAST_ALIKE ? 0 : longest
}

export const alike = <One extends Named>(all: readonly One[], one: Named, search: string): One[] => {
  const wanted = nameKey(search)
  const isElsewhere = ({ section_id }: Named) => (section_id === one.section_id ? 0 : 1)

  return all
    .filter((other) => other.id !== one.id && namesOf(other).some((name) => name.includes(wanted)))
    .map((other) => ({ other, likeness: likeness(one, other) }))
    .toSorted(
      (first, second) =>
        second.likeness - first.likeness ||
        isElsewhere(first.other) - isElsewhere(second.other) ||
        first.other.name.localeCompare(second.other.name, 'sv'),
    )
    .map(({ other }) => other)
}

export const mergeable = ({ items }: ShownList, item: Item): Item[] =>
  items.filter((one) => one.ticks.length > 0 === item.ticks.length > 0)

type Buying = Pick<Item, 'to_buy'>

export const amountsOf = (one: Buying, other: Buying): Quantity[] =>
  addUp([...one.to_buy, ...other.to_buy], null)

export const canRemember = (pantry: ShownPantry | undefined, one: Item, other: Item): boolean => {
  const inPantry = ({ thing_id }: Item) => pantry?.things.find(({ id }) => id === thing_id)?.id
  const [own, theirs] = [inPantry(one), inPantry(other)]

  return own !== theirs
}
