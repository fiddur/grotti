import type { Item, Lang, ListSort } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'

import { isTicked } from '../copy/shown.ts'

export interface Group {
  id: string
  kind: 'kept' | 'section' | 'other' | 'all' | 'enough' | 'cart'
  name: string
  items: Item[]
}

const LAST = '9999'

const tickedAt = ({ ticks }: Item): string => ticks[0]?.at ?? LAST

const byName =
  (lang: Lang) =>
  (one: Item, other: Item): number =>
    one.name.localeCompare(other.name, lang)

const leftIn = ({ sections, list }: ShownList, items: Item[], sort: ListSort, lang: Lang): Group[] => {
  if (sort !== 'store') {
    return [
      { id: 'all', kind: 'all', name: '', items: sort === 'name' ? items.toSorted(byName(lang)) : items },
    ]
  }
  const known = new Set(sections.map(({ id }) => id))
  const others = items.filter(({ section_id }) => section_id === null || !known.has(section_id))

  return [
    ...sections.map(({ id, name }) => ({
      id,
      kind: 'section' as const,
      name,
      items: items.filter(({ section_id }) => section_id === id),
    })),
    { id: list.id, kind: others.length === items.length ? 'all' : 'other', name: '', items: others },
  ]
}

export const groupsOf = (shown: ShownList, lang: Lang): Group[] => {
  const kept = shown.items.filter((item) => item.kept !== null)
  const others = shown.items.filter((item) => item.kept === null)
  const cart = others.filter(isTicked)
  const enough = others.filter((item) => !isTicked(item) && item.enough)
  const left = others.filter((item) => !isTicked(item) && !item.enough)
  const groups: Group[] = [
    { id: 'kept', kind: 'kept', name: '', items: kept },
    ...leftIn(shown, left, shown.list.sort, lang),
    { id: 'enough', kind: 'enough', name: '', items: enough },
    {
      id: 'cart',
      kind: 'cart',
      name: '',
      items: cart.toSorted((one, other) => tickedAt(other).localeCompare(tickedAt(one))),
    },
  ]

  return groups.filter(({ items }) => items.length > 0)
}
