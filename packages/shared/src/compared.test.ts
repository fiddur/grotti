import { describe, expect, it } from 'vitest'

import type { Compared } from './types.ts'

import { statusOf } from './compared.ts'
import { sayIn } from './texts/index.ts'

const milk: Compared = {
  id: '1',
  name: 'Mjölk',
  thing_id: 'milk',
  needed: { amount: 1, unit: 'l' },
  state: 'short',
  at_home: [{ amount: 3, unit: 'dl' }],
  places: ['Kylskåpet'],
  to_buy: { amount: 7, unit: 'dl' },
}

const said = (given: Partial<Compared>, is_used_above = false) =>
  statusOf({ ...milk, ...given }, is_used_above, sayIn('en'), { lang: 'en', measures: 'kitchen' })

describe('what is said about an ingredient', () => {
  it('tells how much is there, and where', () => {
    expect(said({})).toBe('Short by 7 dl, 3 dl in Kylskåpet')
    expect(said({ places: [] })).toBe('Short by 7 dl, 3 dl at home')
    expect(said({ state: 'enough', places: ['Kylskåpet', 'Frysen'] })).toBe(
      'Enough, 3 dl in Kylskåpet and Frysen',
    )
    expect(said({ state: 'some' })).toBe('3 dl in Kylskåpet')
  })

  it('makes sense without an amount', () => {
    expect(said({ state: 'enough', at_home: [] })).toBe('Enough in Kylskåpet')
    expect(said({ state: 'enough', at_home: [], places: [] })).toBe('Enough')
    expect(said({ state: 'some', at_home: [] })).toBe('Some in Kylskåpet, amount not noted')
    expect(said({ state: 'some', at_home: [], places: [] })).toBe('Some at home, amount not noted')
    expect(said({ state: 'missing' })).toBe('Not at home')
    expect(said({ state: 'always' })).toBe('Always at home')
  })

  it('does not count what a row above needs', () => {
    expect(said({}, true)).toBe('Short by 7 dl, the rest is used above')
  })
})
