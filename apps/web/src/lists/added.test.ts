import type { Author, Item, ListSummary, Me } from '@grotti/shared'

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

const shown = (items: Item[]): ShownList => ({ list, sections: [], items, unsent: new Set() })

const BEGAN = at(0)

const milk = added('milk', olle)
const bread = added('bread', olle)

const follow = (...looks: Item[][]): AddedMeanwhile | undefined =>
  looks.reduce<AddedMeanwhile | undefined>(
    (before, items) => addedMeanwhile(before, { me: elin }, shown(items), BEGAN),
    undefined,
  )

describe('what others add while someone shops', () => {
  it('is told, but not what was there from the start', () => {
    expect(follow([milk])?.untold).toEqual([])
    expect(follow([milk], [milk, bread])?.untold).toEqual(['bread'])
    expect(follow([milk], [milk, bread], [milk, bread])?.untold).toEqual(['bread'])
  })

  it('is not what the person adds', () => {
    expect(follow([], [added('eggs', authorOf(elin))])?.untold).toEqual([])
  })

  it('is no longer told when there is nothing more to do with it', () => {
    const tick = { seq: 2, at: at(2), by: olle }
    for (const settled of [
      { ...bread, ticks: [tick] },
      { ...bread, next_time: [tick] },
      { ...bread, enough: true },
    ]) {
      expect(follow([milk], [milk, bread], [milk, settled])?.untold).toEqual([])
    }
    expect(follow([milk], [milk, bread], [milk])?.untold).toEqual([])
  })

  it('is told by its new id when two are merged, and what was known stays known', () => {
    expect(follow([], [bread], [{ ...milk, also_ids: ['bread'] }])?.untold).toEqual(['milk'])
    expect(follow([bread], [{ ...milk, also_ids: ['bread'] }])?.untold).toEqual([])
  })

  it('is also what was in the cart and is needed again, unless the person says so', () => {
    const tick = { seq: 2, at: at(2), by: authorOf(elin) }
    const inCart = { ...milk, ticks: [tick] }
    const again = (by: Author): Item => ({
      ...milk,
      also_ids: ['more'],
      parts: [...milk.parts, ...added('more', by).parts.map((part) => ({ ...part, at: at(3) }))],
    })
    expect(follow([inCart], [again(olle)])?.untold).toEqual(['milk'])
    expect(follow([inCart], [again(authorOf(elin))])?.untold).toEqual([])
    expect(follow([milk], [again(olle)])?.untold).toEqual([])
    expect(follow([inCart], [milk])?.untold).toEqual([])
  })

  it('is what comes through an app that the person has connected', () => {
    const eggs = added('eggs', { ...authorOf(elin), through: 'ICA' })
    expect(follow([milk], [milk, eggs])?.untold).toEqual(['eggs'])
    expect(whoAdded({ me: elin, say: sayIn('en') }, eggs, shown([eggs]))).toBe('ICA')
    expect(whoAdded({ me: elin, say: sayIn('en') }, bread, shown([bread]))).toBe('Olle')
  })

  it('starts over with the next trip, and is nothing when nobody shops', () => {
    const before = follow([milk], [milk, bread])
    expect(addedMeanwhile(before, { me: elin }, shown([milk, bread]), at(5))?.untold).toEqual([])
    expect(addedMeanwhile(before, { me: elin }, shown([milk, bread]), undefined)).toBeUndefined()
  })
})
