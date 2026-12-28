import { describe, expect, it } from 'vitest'

import { whoSees } from './who-sees.ts'

const homes = [{ id: 'home' }, { id: 'cabin' }]

describe('who sees a new list', () => {
  it('is the household on the screen until someone picks', () => {
    expect(whoSees(null, 'home', homes)).toBe('home')
    expect(whoSees(null, 'cabin', homes)).toBe('cabin')
    expect(whoSees(null, undefined, [])).toBeNull()
  })

  it('stays with only the person when another household is shown', () => {
    const onlyMe = { household_id: null, shown: 'home' }

    expect(whoSees(onlyMe, 'home', homes)).toBeNull()
    expect(whoSees(onlyMe, 'cabin', homes)).toBeNull()
    expect(whoSees(onlyMe, undefined, [])).toBeNull()
  })

  it('is the household that was picked, while the same one is shown and it is there', () => {
    const cabin = { household_id: 'cabin', shown: 'home' }

    expect(whoSees(cabin, 'home', homes)).toBe('cabin')
    expect(whoSees(cabin, 'home', homes.slice(0, 1))).toBe('home')
    expect(whoSees(cabin, 'third', [...homes, { id: 'third' }])).toBe('third')
  })
})
