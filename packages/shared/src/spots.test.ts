import { describe, expect, it } from 'vitest'

import cases from '../../../amount-cases/spots.json' with { type: 'json' }
import { SpotCasesSchema } from './merge/testing.ts'
import { spotsHolding, spotsIn, spotsOf } from './spots.ts'

describe('the cases for spots', () => {
  it.each(SpotCasesSchema.parse(cases))('$about', ({ written, spots, holding }) => {
    expect(spotsOf(written)).toEqual(spots)
    expect(spotsOf(written.toReversed())).toEqual(spots)
    expect(Object.fromEntries(Object.keys(holding).map((spot) => [spot, spotsHolding(spot, spots)]))).toEqual(
      holding,
    )
  })
})

describe('the spots of a place', () => {
  it('are those of its things, and of nothing elsewhere', () => {
    const things = [
      {
        stock: [
          { place_id: 'boxes', spot: 'B' },
          { place_id: 'shelf', spot: 'Top' },
        ],
      },
      {
        stock: [
          { place_id: 'boxes', spot: 'A' },
          { place_id: null, spot: '' },
        ],
      },
    ]

    expect(spotsIn(things, 'boxes')).toEqual(['A', 'B'])
    expect(spotsIn(things, 'freezer')).toEqual([])
  })
})
