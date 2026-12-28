import type { Item, Lang } from '@grotti/shared'

import { hasId, sectionsOn } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'

import { isTicked } from '../copy/shown.ts'
import { isPutOff } from './later.ts'

export interface Group {
  id: string
  kind: 'landed' | 'kept' | 'section' | 'other' | 'all' | 'enough' | 'later' | 'cart'
  name: string
  items: Item[]
}

const LAST = '9999'

const tickedAt = ({ ticks }: Item): string => ticks[0]?.at ?? LAST

const byName =
  (lang: Lang) =>
  (one: Item, other: Item): number =>
    one.name.localeCompare(other.name, lang)

const inOneCard = ({ list: { sort } }: ShownList, items: Item[], lang: Lang): Group[] => [
  { id: 'all', kind: 'all', name: '', items: sort === 'added' ? items : items.toSorted(byName(lang)) },
]

const bySection = (shown: ShownList, items: Item[], lang: Lang): Group[] => {
  const { sections, list } = shown
  const known = new Set(sections.map(({ id }) => id))
  const isElsewhere = ({ section_id }: Item) => section_id === null || !known.has(section_id)
  const hasSections = !shown.items.every(isElsewhere)

  return [
    ...sectionsOn(list, sections, lang).map(({ id, name }) => ({
      id,
      kind: 'section' as const,
      name,
      items: items.filter(({ section_id }) => section_id === id),
    })),
    { id: list.id, kind: hasSections ? 'other' : 'all', name: '', items: items.filter(isElsewhere) },
  ]
}

const landedIn = (items: readonly Item[], ids: readonly string[]): Item[] => [
  ...new Set(
    ids.flatMap((id) => items.filter((item) => hasId(item, id) && item.kept === null && !isTicked(item))),
  ),
]

export const groupsOf = (
  shown: ShownList,
  lang: Lang,
  landed_ids: readonly string[] = [],
  began_at?: string,
): Group[] => {
  const isAway = (item: Item) => began_at !== undefined && isPutOff(item, began_at)
  const kept = shown.items.filter((item) => item.kept !== null)
  const landed = landedIn(
    shown.items.filter((item) => !isAway(item)),
    landed_ids,
  )
  const others = shown.items.filter((item) => item.kept === null && !landed.includes(item))
  const cart = others.filter(isTicked)
  const enough = others.filter((item) => !isTicked(item) && item.enough)
  const left = others.filter((item) => !isTicked(item) && !item.enough)
  const wanted = left.filter((item) => !isAway(item))
  const groups: Group[] = [
    { id: 'landed', kind: 'landed', name: '', items: landed },
    { id: 'kept', kind: 'kept', name: '', items: kept },
    ...(began_at === undefined ? inOneCard : bySection)(shown, wanted, lang),
    { id: 'enough', kind: 'enough', name: '', items: enough },
    { id: 'later', kind: 'later', name: '', items: left.filter(isAway) },
    {
      id: 'cart',
      kind: 'cart',
      name: '',
      items: cart.toSorted((one, other) => tickedAt(other).localeCompare(tickedAt(one))),
    },
  ]

  return groups.filter(({ items }) => items.length > 0)
}
