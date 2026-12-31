import { describe, expect, it } from 'vitest'

import { labelsIn, labelsOf, labelsOn, labelWith } from './labels.ts'

const labels = [
  { id: 'now', name: 'Needed now', emoji: '❗' },
  { id: 'found', name: 'If found', emoji: null },
  { id: 'party', name: 'For the party', emoji: null },
]

describe('labels', () => {
  it('shows those that every household starts with in the language of the reader, or of the list', () => {
    expect(labelsIn('sv', labels).map(({ name }) => name)).toEqual([
      'Behövs nu',
      'Om det finns',
      'For the party',
    ])
    expect(labelsOn({ lang: 'en' }, [{ id: 'now', name: 'Behövs nu', emoji: '🔥' }], 'sv')).toEqual([
      { id: 'now', name: 'Needed now', emoji: '🔥' },
    ])
    expect(labelsOn({ lang: 'as_written' }, labels, 'en')).toEqual(labels)
  })

  it('finds one by its name in any language', () => {
    expect(labelWith(labels, 'om det  finns')?.id).toBe('found')
    expect(labelWith(labels, 'for the party')?.id).toBe('party')
    expect(labelWith(labels, 'Till festen')).toBe(undefined)
  })

  it('tells the labels of an item in the order of the household, without those that are gone', () => {
    expect(labelsOf({ label_ids: ['gone', 'party', 'now'] }, labels).map(({ id }) => id)).toEqual([
      'now',
      'party',
    ])
    expect(labelsOf({}, labels)).toEqual([])
  })
})
