import { describe, expect, it } from 'vitest'

import { isNamed, matchingAfter, oftenAfter, together } from './suggestions.ts'

const named = (name: string, item_id: string | null = null) => ({
  name,
  item_id,
  thing_id: null,
  bought_every_days: null,
  level: null,
  at_home: [],
  on_list: [],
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
  it('stay where they are when the server answers, with what it adds last', () => {
    const names = ({ first, later }: ReturnType<typeof matchingAfter>) =>
      [first, later].map((all) => all.map(({ name }) => name))
    const typed = matchingAfter(undefined, 'mj', [named('Mjöl')])
    const answered = matchingAfter(typed, 'mj', [
      named('Mjölk'),
      { ...named('Mjöl'), bought_every_days: 7 },
      named('mj'),
    ])
    expect(names(typed)).toEqual([['Mjöl'], []])
    expect(names(answered)).toEqual([['Mjöl'], ['Mjölk']])
    expect(answered.first[0]?.bought_every_days).toBe(7)
    expect(names(matchingAfter(answered, 'mjö', [named('Mjölk'), named('Mjöl')]))).toEqual([
      ['Mjölk', 'Mjöl'],
      [],
    ])
  })

  it('that come late and are called what was written take the row of that', () => {
    const typed = matchingAfter(undefined, 'mjölk', [])
    const milk = { ...named('Mjölk'), bought_every_days: 7 }
    const answered = matchingAfter(typed, 'mjölk', [milk, named('Mjölkchoklad')])
    expect(typed.same).toBeUndefined()
    expect(answered.same).toBe(milk)
    expect(answered.later.map(({ name }) => name)).toEqual(['Mjölkchoklad'])
    expect(matchingAfter(matchingAfter(undefined, 'mjölk', [milk]), 'mjölk', [milk]).same).toBeUndefined()
  })

  it('of what is often bought stay until all of them are on the list', () => {
    const [milk, bread, eggs] = [named('Mjölk'), named('Bröd'), named('Ägg')]
    const on_list = new Set<string>()
    const isOnList = ({ name }: { name: string }) => on_list.has(name)
    const often = oftenAfter([], [milk, bread], isOnList)
    on_list.add('Mjölk')
    expect(oftenAfter(often, [bread, eggs], isOnList)).toEqual([milk, bread])
    on_list.add('Bröd')
    expect(oftenAfter(often, [eggs], isOnList)).toEqual([eggs])
  })
})
