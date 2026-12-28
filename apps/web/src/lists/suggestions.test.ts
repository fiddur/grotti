import { describe, expect, it } from 'vitest'

import { newId } from '../copy/new-id.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { isNamed, itemOf, together, toldApart } from './suggestions.ts'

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

  it('are told apart by what the pantry calls them when two are called the same', () => {
    const [low, whole, tea] = [
      { ...named('Milk'), thing_id: 'low', thing_name: 'Lättmjölk' },
      { ...named('Milk'), thing_id: 'whole', thing_name: 'Standardmjölk' },
      { ...named('Tea'), thing_id: 'tea', thing_name: 'Te' },
    ]
    const all = [low, whole, tea]

    expect(all.map((one) => toldApart(all, one))).toEqual([['Lättmjölk'], ['Standardmjölk'], []])
  })

  it('are on the list already only when the same thing is', async () => {
    const house = openTimedHouse()
    const { ask, elin, list_id, household_id } = house
    const lang_names = [{ lang: 'en' as const, name: 'Milk' }]
    const things = ['Lättmjölk', 'Standardmjölk'].map((name) => ({ id: newId(), name, lang_names }))
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await ask(elin, 'add_things', { household_id, things })
    const [, whole] = things
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Milk', thing_id: whole?.id }, { name: 'Tea' }] })
    const browser = openBrowser(house, elin)
    await browser.catchUp()
    const items = browser.shown(list_id)?.items ?? []
    const { suggestions } = await ask(elin, 'suggest_things', { list_id, q: 'milk' })

    expect(
      suggestions.map((one) => [one.name, one.thing_name, itemOf(items, one)?.thing_id]).toSorted(),
    ).toEqual([
      ['Milk', 'Lättmjölk', undefined],
      ['Milk', 'Standardmjölk', whole?.id],
    ])
    expect(itemOf(items, named('tea'))?.name).toBe('Tea')
  })
})
