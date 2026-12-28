import { describe, expect, it } from 'vitest'

import { alike, amountsOf } from './merging.ts'

const named = (name: string, section_id: string | null = null, other_names: string[] = []) => ({
  id: name,
  name,
  section_id,
  other_names,
})
const namesOf = (all: { name: string }[]) => all.map(({ name }) => name)

describe('what a row can be merged with', () => {
  it('starts with the names that have most in common', () => {
    const all = [named('Bröd'), named('Mjöl'), named('Mellanmjölk'), named('Mjölk'), named('Ägg')]

    expect(namesOf(alike(all, named('Mjölk'), ''))).toEqual(['Mellanmjölk', 'Mjöl', 'Bröd', 'Ägg'])
  })

  it('counts other names too', () => {
    const all = [named('Bröd'), named('Sockerärtor', null, ['Sugarsnaps'])]

    expect(namesOf(alike(all, named('Sugar snaps'), ''))).toEqual(['Sockerärtor', 'Bröd'])
  })

  it('takes two letters in common for chance, and the same section goes before', () => {
    const all = [named('Bröd', 'bread'), named('Ris', 'dry'), named('Broccoli', 'greens')]

    expect(namesOf(alike(all, named('Brysselkål', 'greens'), ''))).toEqual(['Broccoli', 'Bröd', 'Ris'])
  })

  it('is found by any part of any name', () => {
    const all = [named('Vispgrädde'), named('Kokosmjölk', null, ['Coconut milk']), named('Bröd')]

    expect(namesOf(alike(all, named('Grädde'), 'GRÄD'))).toEqual(['Vispgrädde'])
    expect(namesOf(alike(all, named('Grädde'), 'nut'))).toEqual(['Kokosmjölk'])
    expect(alike(all, named('Grädde'), 'ost')).toEqual([])
  })
})

describe('what two rows become', () => {
  it('adds what goes together and keeps the rest', () => {
    expect(
      amountsOf(
        { to_buy: [{ amount: 1, unit: 'l' }] },
        {
          to_buy: [
            { amount: 5, unit: 'dl' },
            { amount: 2, unit: 'pkt' },
          ],
        },
      ),
    ).toEqual([
      { amount: 1.5, unit: 'l' },
      { amount: 2, unit: 'pkt' },
    ])
  })
})
