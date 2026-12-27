import { describe, expect, it } from 'vitest'

import { isNamed, together } from './suggestions.ts'

const named = (name: string, item_id: string | null = null) => ({
  name,
  item_id,
  thing_id: null,
  bought_every_days: null,
  level: null,
  at_home: [],
})

describe('suggestions', () => {
  it('match the start of any word', () => {
    expect(isNamed('Vispgrädde', 'visp')).toBe(true)
    expect(isNamed('Röda linser', 'lin')).toBe(true)
    expect(isNamed('Röda linser', 'röda l')).toBe(true)
    expect(isNamed('Vispgrädde', 'grädde')).toBe(false)
  })

  it('come from the server first, and each thing once', () => {
    expect(
      together([named('mjölk', 'item'), named('Mjöl')], [named('Mjölk')]).map(({ name }) => name),
    ).toEqual(['Mjölk', 'Mjöl'])
  })
})
