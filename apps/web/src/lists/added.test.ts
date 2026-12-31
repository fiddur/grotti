import type { Author, Item, ItemDeed, ListSummary, Me } from '@grotti/shared'

import { mergeItem, sayIn } from '@grotti/shared'
import { describe, expect, it } from 'vitest'

import type { ShownList } from '../copy/shown.ts'
import type { AddedMeanwhile } from './added.ts'

import { authorOf } from '../copy/shown.ts'
import { addedMeanwhile, whoAdded } from './added.ts'

const elin: Me = {
  id: 'elin',
  name: 'Elin',
  email: null,
  lang: 'en',
  role: 'user',
  app: null,
  rights: [],
}
const olle = authorOf({ id: 'olle', name: 'Olle' })
const maja = authorOf({ id: 'maja', name: 'Maja' })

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

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 29, 12, minute)).toISOString()

const added = (name: string, by: Author): Item => {
  const part = {
    id: `${name}-part`,
    kind: 'added' as const,
    amount: null,
    unit: null,
    label: null,
    url: null,
  }
  const item = mergeItem(
    [],
    { seq: 1, seen: 0, by, at: at(1) },
    { list_id: 'list', deed: { did: 'added', id: name, name, thing_id: null, section_id: null, part } },
  )
  if (item === null) throw new Error(`${name} was not added`)

  return item
}

const shown = (items: Item[]): ShownList => ({ list, sections: [], labels: [], items, unsent: new Set() })

const BEGAN = at(0)

const milk = added('milk', olle)
const bread = added('bread', olle)

const me = authorOf(elin)

type Look = Item[] | { items: Item[]; seen: number }

const lastSeqIn = (items: Item[]): number => Math.max(0, ...items.map(({ seq }) => seq))

const follow = (...looks: Look[]): AddedMeanwhile | undefined =>
  looks.reduce<AddedMeanwhile | undefined>((before, look) => {
    const { items, seen } = Array.isArray(look) ? { items: look, seen: lastSeqIn(look) } : look

    return addedMeanwhile(before, { me: elin, copy: { seen } }, shown(items), BEGAN)
  }, undefined)

const made = (seq: number, by: Author) => ({ seq, seen: seq - 1, by, at: at(seq) })

const sure = (item: Item | null): Item => {
  if (item === null) throw new Error('It is gone')

  return item
}

const later = (item: Item, seq: number, by: Author, deed: ItemDeed): Item =>
  sure(mergeItem([item], made(seq, by), { list_id: 'list', item_id: item.id, deed }))

const again = (item: Item, seq: number, by: Author): Item => {
  const part = { id: `part-${seq}`, kind: 'added' as const, amount: null, unit: null, label: null, url: null }
  const what = { id: `more-${seq}`, name: item.name, thing_id: null, section_id: null, part }

  return sure(mergeItem([item], made(seq, by), { list_id: 'list', deed: { did: 'added', ...what } }))
}

const inCart = later(milk, 2, me, { did: 'ticked' })
const twoLitres = { did: 'amount' as const, part_id: 'total', amount: 2, unit: 'l' }

const ids = (state: AddedMeanwhile | undefined) => state?.untold.map(({ id }) => id)
const told = (state: AddedMeanwhile | undefined) => state?.untold.map(({ id, by }) => `${by.name} ${id}`)

describe('what others add while someone shops', () => {
  it('is told, but not what was there from the start', () => {
    expect(ids(follow([milk]))).toEqual([])
    expect(ids(follow([milk], [milk, bread]))).toEqual(['bread'])
    expect(ids(follow([milk], [milk, bread], [milk, bread]))).toEqual(['bread'])
  })

  it('is not what the person adds', () => {
    expect(ids(follow([], [added('eggs', authorOf(elin))]))).toEqual([])
  })

  it('is no longer told when there is nothing more to do with it', () => {
    const tick = { seq: 2, at: at(2), by: olle }
    for (const settled of [
      { ...bread, ticks: [tick] },
      { ...bread, next_time: [tick] },
      { ...bread, enough: true },
    ]) {
      expect(ids(follow([milk], [milk, bread], [milk, settled]))).toEqual([])
    }
    expect(ids(follow([milk], [milk, bread], [milk]))).toEqual([])
  })

  it('is told by its new id when two are merged, and what was known stays known', () => {
    expect(ids(follow([], [bread], [{ ...milk, also_ids: ['bread'] }]))).toEqual(['milk'])
    expect(ids(follow([bread], [{ ...milk, also_ids: ['bread'] }]))).toEqual([])
  })

  it('is also what was in the cart and is needed again, unless the person says so', () => {
    expect(told(follow([inCart], [again(inCart, 3, olle)]))).toEqual(['Olle milk'])
    expect(told(follow([inCart], [again(inCart, 3, me)]))).toEqual([])
    expect(told(follow([milk], [again(milk, 3, olle)]))).toEqual([])
    expect(told(follow([inCart], [later(inCart, 3, olle, { did: 'unticked' })]))).toEqual([])
  })

  it('keeps who it was when more is done to it', () => {
    const own = later(added('oats', me), 2, me, { did: 'ticked' })
    const more = again(own, 3, olle)
    const total = later(more, 4, olle, twoLitres)
    expect(told(follow([own], [more], [total]))).toEqual(['Olle oats'])
    expect(told(follow([own], [total]))).toEqual(['Olle oats'])
    expect(told(follow([], [bread], [again(bread, 3, me)]))).toEqual(['Olle bread'])
    expect(told(follow([inCart], [later(again(inCart, 3, me), 4, me, twoLitres)]))).toEqual([])
  })

  it('is told although an own change was answered before it was read', () => {
    const own = later(bread, 5, me, { did: 'ticked' })
    const looks = (item: Item) =>
      follow(
        { items: [inCart, bread], seen: 2 },
        { items: [inCart, own], seen: 2 },
        { items: [item, own], seen: 5 },
      )
    expect(told(looks(again(inCart, 4, maja)))).toEqual(['Maja milk'])
    const needs = { did: 'needs' as const, parts: [], drops: [], needs_more: true }
    expect(told(looks(later(inCart, 4, { ...maja, through: 'Byggvir' }, needs)))).toEqual(['Byggvir milk'])
  })

  it('is by whoever brought it back, not by the first who added it', () => {
    expect(told(follow({ items: [], seen: 2 }, [again(inCart, 3, maja)]))).toEqual(['Maja milk'])
    const commented = later(later(again(inCart, 3, olle), 4, olle, twoLitres), 5, maja, {
      did: 'commented',
      comment_id: 'comment',
      text: 'Two',
    })
    expect(told(follow([inCart], [commented]))).toEqual(['Olle milk'])
  })

  it('is by whoever brought it back, also when they did more with it before it was read', () => {
    const more: ItemDeed[][] = [
      [{ did: 'commented', comment_id: 'comment', text: 'Lactose free' }],
      [{ did: 'details', name: 'oat milk' }],
      [{ did: 'ticked' }, { did: 'unticked' }],
      [twoLitres, { did: 'commented', comment_id: 'comment', text: 'Two' }],
    ]
    for (const deeds of more) {
      const back = deeds.reduce(
        (item, deed, index) => later(item, 4 + index, maja, deed),
        again(inCart, 3, maja),
      )
      expect(told(follow([inCart], [back]))).toEqual(['Maja milk'])
    }
  })

  it('is what somebody else brings back after it was removed, not what the person brings back', () => {
    const back = (by: Author, added_by: Author) => later(added('eggs', added_by), 3, by, { did: 'kept' })
    expect(told(follow([milk], [milk, back(me, olle)]))).toEqual([])
    expect(told(follow([milk], [milk, back(maja, me)]))).toEqual(['Maja eggs'])
    expect(told(follow([milk], [later(milk, 3, maja, { did: 'kept' })]))).toEqual([])
  })

  it('is what an app needs more of, when it was in the cart', () => {
    const app = { ...me, through: 'Byggvir' }
    const needs = { did: 'needs' as const, parts: [], drops: [], needs_more: true }
    expect(told(follow([inCart], [later(inCart, 3, app, needs)]))).toEqual(['Byggvir milk'])
    expect(told(follow([inCart], [later(inCart, 3, app, { ...needs, needs_more: false })]))).toEqual([])
  })

  it('is what comes through an app that the person has connected', () => {
    const through = { ...me, through: 'ICA' }
    const here = { me: elin, say: sayIn('en') }
    expect(ids(follow([milk], [milk, added('eggs', through)]))).toEqual(['eggs'])
    expect(whoAdded(here, through)).toBe('ICA')
    expect(whoAdded(here, olle)).toBe('Olle')
  })

  it('starts over with the next trip, and is nothing when nobody shops', () => {
    const before = follow([milk], [milk, bread])
    expect(ids(addedMeanwhile(before, { me: elin, copy: { seen: 1 } }, shown([milk, bread]), at(5)))).toEqual(
      [],
    )
    expect(
      addedMeanwhile(before, { me: elin, copy: { seen: 1 } }, shown([milk, bread]), undefined),
    ).toBeUndefined()
  })
})
