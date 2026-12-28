import { describe, expect, it } from 'vitest'

import { newId } from '../copy/new-id.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { isNamed, itemOf, keyAmong, matchingAfter, oftenAfter, together, toldApart } from './suggestions.ts'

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

  it('stay where they are when the server answers, with what it adds last', () => {
    const names = ({ others }: ReturnType<typeof matchingAfter>) => others.map(({ name }) => name)
    const typed = matchingAfter(undefined, 'mj', [named('Mjöl')])
    const answered = matchingAfter(typed, 'mj', [named('Mjölk'), { ...named('Mjöl'), bought_every_days: 7 }])
    expect(names(typed)).toEqual(['Mjöl'])
    expect(names(answered)).toEqual(['Mjöl', 'Mjölk'])
    expect(answered.others[0]?.bought_every_days).toBe(7)
    expect(names(matchingAfter(answered, 'mjö', [named('Mjölk'), named('Mjöl')]))).toEqual(['Mjölk', 'Mjöl'])
  })

  it('of two things with one name each keep their place, whatever order the server gives', () => {
    const local = matchingAfter(undefined, 'milk', [named('Milk'), named('Milkshake')])
    const [low, whole] = ['low', 'whole'].map((thing_id) => ({ ...named('Milk'), thing_id }))
    const [shake] = [named('Milkshake')]
    if (low === undefined || whole === undefined || shake === undefined) throw new Error('Nothing to add')
    const answered = matchingAfter(local, 'milk', [low, whole, shake])
    const again = matchingAfter(answered, 'milk', [whole, low, shake])

    expect(answered).toEqual({ q: 'milk', same: low, others: [shake, whole] })
    expect(again).toEqual(answered)
    const all = [low, ...answered.others]
    expect(all.map((one) => keyAmong(all, one))).toEqual(['milk 0', 'milkshake 0', 'milk 1'])
  })

  it('that are called what was written take the row of that', () => {
    const typed = matchingAfter(undefined, 'mjölk', [named('Mjölkchoklad')])
    const milk = { ...named('Mjölk'), bought_every_days: 7 }
    const answered = matchingAfter(typed, 'mjölk', [milk, named('Mjölkchoklad')])
    expect(typed.same).toBeUndefined()
    expect(answered.same).toBe(milk)
    expect(answered.others.map(({ name }) => name)).toEqual(['Mjölkchoklad'])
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
