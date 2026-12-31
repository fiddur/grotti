import type { Item } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import { itemNamed } from '../testing/items.ts'
import { howManyHave, labelling, selectedIn, turned } from './selecting.ts'

const [milk, bread, butter] = [itemNamed('milk'), itemNamed('bread'), itemNamed('butter')]

const now = { id: 'now' }

const labelled = (item: Item): Item => ({ ...item, label_ids: ['now'] })

describe('selecting', () => {
  it('turns one thing at a time', () => {
    expect(turned(turned([], milk), bread)).toEqual(['milk', 'bread'])
    expect(turned(['milk', 'bread'], milk)).toEqual(['bread'])
  })

  it('leaves out what is no longer there', () => {
    expect(selectedIn([milk, butter], ['bread', 'butter'])).toEqual([butter])
  })

  it('follows a thing that has become one with another', () => {
    const both = { ...milk, also_ids: ['bread'] }
    expect(selectedIn([both], ['bread', 'milk'])).toEqual([both])
    expect(turned(['bread', 'milk'], both)).toEqual([])
  })
})

describe('labelling', () => {
  it('marks those that lack the label', () => {
    const things = [labelled(milk), bread, butter]
    expect(howManyHave(things, now)).toBe(1)
    expect(labelling(things, now)).toEqual(
      ['bread', 'butter'].map((item_id) => ({
        operation: 'update_item',
        input: { list_id: 'list', item_id, add_labels: ['now'] },
      })),
    )
  })

  it('takes it off when all have it', () => {
    expect(labelling([milk, bread].map(labelled), now)).toEqual(
      ['milk', 'bread'].map((item_id) => ({
        operation: 'update_item',
        input: { list_id: 'list', item_id, remove_labels: ['now'] },
      })),
    )
  })
})
