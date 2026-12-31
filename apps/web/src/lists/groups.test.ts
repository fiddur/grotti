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

const after = (item: Item, made: Made, did: 'ticked' | 'removed' | 'put_off' | 'brought_back'): Item => {
  const changed = mergeItem([item], made, { list_id: 'list', item_id: item.id, deed: { did } })
  if (changed === null) throw new Error(`${item.name} is not there`)

  return changed
}

const shown = (items: Item[], sort: ListSummary['sort'] = 'store'): ShownList => ({
  list: { ...list, sort },
  sections,
  labels: [],
  items,
  unsent: new Set(),
})

const seenIn = (given: ShownList, began_at?: string, landed: string[] = []) =>
  groupsOf(given, 'sv', landed, began_at).map(({ kind, name, items }) => [
    name || kind,
    items.map((item) => item.name),
  ])

const BEGAN = at(10).at

describe('the groups of a list', () => {
  const milk = added('Mjölk', 'dairy', at(1))
  const apples = added('Äpplen', 'fruit', at(2))
  const soap = added('Tvål', null, at(3))

  it('are one when nobody shops, by name or in the order things were added', () => {
    expect(seenIn(shown([soap, apples, milk]))).toEqual([['all', ['Mjölk', 'Tvål', 'Äpplen']]])
    expect(seenIn(shown([soap, apples, milk], 'name'))).toEqual([['all', ['Mjölk', 'Tvål', 'Äpplen']]])
    expect(seenIn(shown([soap, apples, milk], 'added'))).toEqual([['all', ['Tvål', 'Äpplen', 'Mjölk']]])
  })

  it('follow the way through the store while shopping, with what has no section first', () => {
    for (const sort of ['store', 'name', 'added'] as const) {
      expect(seenIn(shown([soap, milk, apples], sort), BEGAN)).toEqual([
        ['other', ['Tvål']],
        ['Frukt och grönt', ['Äpplen']],
        ['Mejeri och ägg', ['Mjölk']],
      ])
    }
  })

  it('have no name when nothing has a section', () => {
    expect(seenIn(shown([soap]), BEGAN)).toEqual([['all', ['Tvål']]])
  })

  it('put what is in a section that is gone with what has none', () => {
    expect(seenIn(shown([milk, added('Dill', 'gone', at(4))]), BEGAN)).toEqual([
      ['other', ['Dill']],
      ['Mejeri och ägg', ['Mjölk']],
    ])
  })

  it('have what was put off since the shopping began by itself, before the cart', () => {
    const given = shown([
      after(milk, at(11), 'put_off'),
      after(soap, at(9), 'put_off'),
      after(apples, at(12), 'ticked'),
    ])
    expect(seenIn(given, BEGAN)).toEqual([
      ['other', ['Tvål']],
      ['later', ['Mjölk']],
      ['cart', ['Äpplen']],
    ])
    expect(seenIn(given, at(12).at)).toEqual([
      ['other', ['Tvål']],
      ['Mejeri och ägg', ['Mjölk']],
      ['cart', ['Äpplen']],
    ])
    expect(seenIn(given)).toEqual([
      ['all', ['Mjölk', 'Tvål']],
      ['cart', ['Äpplen']],
    ])
  })

  it('have what was put off back in its section when somebody wants it now', () => {
    const milk_off = after(milk, at(11), 'put_off')
    expect(seenIn(shown([after(milk_off, at(12), 'brought_back')]), BEGAN)).toEqual([
      ['Mejeri och ägg', ['Mjölk']],
    ])
    expect(seenIn(shown([after(milk_off, at(12), 'ticked')]), BEGAN)).toEqual([['cart', ['Mjölk']]])
  })

  it('do not keep what was put off by the field, though it was just added', () => {
    expect(seenIn(shown([after(milk, at(11), 'put_off'), soap]), BEGAN, ['Mjölk', 'Tvål'])).toEqual([
      ['landed', ['Tvål']],
      ['later', ['Mjölk']],
    ])
  })

  it('leave what is enough at home, and what needs a look, where they are when put off', () => {
    const kept = after(after(milk, at(11, gun), 'ticked'), at(12, elin, 4), 'removed')
    const given = shown([
      { ...after(soap, at(13), 'put_off'), enough: true },
      { ...kept, ticks: [], next_time: [{ seq: 13, at: at(13).at, by: elin }] },
    ])
    expect(seenIn(given, BEGAN)).toEqual([
      ['kept', ['Mjölk']],
      ['enough', ['Tvål']],
    ])
  })

  it('have the cart last, with the latest tick first', () => {
    expect(seenIn(shown([after(milk, at(5), 'ticked'), after(apples, at(6), 'ticked'), soap]))).toEqual([
      ['all', ['Tvål']],
      ['cart', ['Äpplen', 'Mjölk']],
    ])
  })

  it('have what was just added first, the latest at the top, until it is ticked', () => {
    const given = shown([milk, apples, soap])
    const names = (landed: string[], items = given) => seenIn(items, BEGAN, landed)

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
    expect(seenIn(shown([apples, kept]), BEGAN)).toEqual([
      ['kept', ['Mjölk']],
      ['Frukt och grönt', ['Äpplen']],
    ])
  })
})
