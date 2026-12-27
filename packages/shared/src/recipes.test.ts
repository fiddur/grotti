import { describe, expect, it } from 'vitest'

import { neededFor, servingsIn } from './recipes.ts'

describe('what a recipe needs', () => {
  it('is the most it asks for, times the servings', () => {
    expect(neededFor({ amount: 3, amount_max: 3.5, unit: 'dl' }, 2)).toEqual({ amount: 7, unit: 'dl' })
    expect(neededFor({ amount: 1, amount_max: null, unit: null }, 1 / 3)).toEqual({
      amount: 0.333333,
      unit: null,
    })
    expect(neededFor({ amount: null, amount_max: null, unit: 'dl' }, 2)).toBeNull()
  })

  it('is counted from one batch when the recipe does not say how many it is for', () => {
    expect([4, null, 0].map((servings) => servingsIn({ servings }))).toEqual([4, 1, 1])
  })
})
