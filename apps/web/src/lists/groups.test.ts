import type { Item, ListSummary, Made, Section } from '@grotti/shared'

import { mergeItem } from '@grotti/shared'
import { describe, expect, it } from 'vitest'

import type { ShownList } from '../copy/shown.ts'

import { authorOf } from '../copy/shown.ts'
import { groupsOf } from './groups.ts'

const elin = authorOf({ id: 'elin', name: 'Elin' })
const gun = authorOf({ id: 'gun', name: 'Gun' })

const sections: Section[] = [
  { id: 'fruit', name: 'Frukt och grönt' },
  { id: 'dairy', name: 'Mejeri och ägg' },
]

const list: ListSummary = {
  id: 'list',
  seq: 1,
  name: 'Veckohandling',
  sort: 'store',
  household_id: null,
  seen_as: 'maker',
  can_manage: true,
  made_by: null,
  left: 0,
  ticked: 0,
  people: [],
  guests: [],
  fed_by: [],
  here: [],
  ticking: null,
  latest: null,
  ica_name: null,
  deleted_at: null,
}

const at = (seq: number, by = elin, seen = seq - 1): Made => ({
  seq,
  seen,
  by,
  at: new Date(Date.UTC(2026, 11, 27, 12, seq)).toISOString(),
})

const added = (name: string, section_id: string | null, made: Made): Item => {
  const part = {
    id: `${name}-part`,
    kind: 'added' as const,
    amount: null,
    unit: null,
    label: null,
    url: null,
  }
  const item = mergeItem([], made, {
    list_id: 'list',
    deed: { did: 'added', id: name, name, thing_id: null, section_id, part },
  })
  if (item === null) throw new Error(`${name} was not added`)

  return item
}

const after = (item: Item, made: Made, did: 'ticked' | 'removed'): Item => {
  const changed = mergeItem([item], made, { list_id: 'list', item_id: item.id, deed: { did } })
  if (changed === null) throw new Error(`${item.name} is not there`)

  return changed
}

const shown = (items: Item[], sort: ListSummary['sort'] = 'store'): ShownList => ({
  list: { ...list, sort },
  sections,
  items,
  unsent: new Set(),
})

const seenIn = (given: ShownList) =>
  groupsOf(given, 'sv').map(({ kind, name, items }) => [name || kind, items.map((item) => item.name)])

describe('the groups of a list', () => {
  const milk = added('Mjölk', 'dairy', at(1))
  const apples = added('Äpplen', 'fruit', at(2))
  const soap = added('Tvål', null, at(3))

  it('follow the way through the store, with what has no section last', () => {
    expect(seenIn(shown([soap, milk, apples]))).toEqual([
      ['Frukt och grönt', ['Äpplen']],
      ['Mejeri och ägg', ['Mjölk']],
      ['other', ['Tvål']],
    ])
  })

  it('have no name when nothing has a section', () => {
    expect(seenIn(shown([soap]))).toEqual([['all', ['Tvål']]])
  })

  it('put a section that is gone among the other things', () => {
    expect(seenIn(shown([milk, added('Dill', 'gone', at(4))]))).toEqual([
      ['Mejeri och ägg', ['Mjölk']],
      ['other', ['Dill']],
    ])
  })

  it('are one, by name or in the order things were added', () => {
    expect(seenIn(shown([soap, apples, milk], 'name'))).toEqual([['all', ['Mjölk', 'Tvål', 'Äpplen']]])
    expect(seenIn(shown([soap, apples, milk], 'added'))).toEqual([['all', ['Tvål', 'Äpplen', 'Mjölk']]])
  })

  it('have the cart last, with the latest tick first', () => {
    expect(seenIn(shown([after(milk, at(5), 'ticked'), after(apples, at(6), 'ticked'), soap]))).toEqual([
      ['all', ['Tvål']],
      ['cart', ['Äpplen', 'Mjölk']],
    ])
  })

  it('have what was just added first, the latest at the top, until it is ticked', () => {
    const given = shown([milk, apples, soap])
    const names = (landed: string[], items = given) =>
      groupsOf(items, 'sv', landed).map(({ kind, name, items: all }) => [
        name || kind,
        all.map((one) => one.name),
      ])

    expect(names(['Tvål', 'Mjölk'])).toEqual([
      ['landed', ['Tvål', 'Mjölk']],
      ['Frukt och grönt', ['Äpplen']],
    ])
    expect(names(['Tvål'], shown([milk, after(soap, at(5), 'ticked')]))).toEqual([
      ['Mejeri och ägg', ['Mjölk']],
      ['cart', ['Tvål']],
    ])
    expect(names(['Lättmjölk', 'Mjölk'], shown([{ ...milk, also_ids: ['Lättmjölk'] }]))).toEqual([
      ['landed', ['Mjölk']],
    ])
  })

  it('have what was kept first, also when it is ticked', () => {
    const kept = after(after(milk, at(5, gun), 'ticked'), at(6, elin, 4), 'removed')
    expect(kept.kept).not.toBeNull()
    expect(seenIn(shown([apples, kept]))).toEqual([
      ['kept', ['Mjölk']],
      ['Frukt och grönt', ['Äpplen']],
    ])
  })
})
