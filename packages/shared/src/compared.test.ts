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

const said = (given: Partial<Compared>, above: Partial<Compared>[] = []) =>
  statusOf(
    { ...milk, ...given },
    above.map((one) => ({ ...milk, ...one })),
    sayIn('en'),
    { lang: 'en', measures: 'kitchen' },
  )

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

  it('says when rows above use some of the same thing', () => {
    const shared = 'Short by 7 dl, the rows above use some of it'
    expect(said({}, [{ state: 'enough' }])).toBe(shared)
    expect(said({}, [{ state: 'short' }])).toBe(shared)

    const alone = 'Short by 7 dl, 3 dl in Kylskåpet'
    expect(said({}, [{ state: 'some', needed: null }])).toBe(alone)
    expect(said({}, [{ state: 'enough', needed: { amount: 0, unit: 'dl' } }])).toBe(alone)
    expect(said({}, [{ state: 'enough', thing_id: 'cream' }])).toBe(alone)
    expect(said({ thing_id: null }, [{ state: 'short', thing_id: null }])).toBe(alone)
  })
})
