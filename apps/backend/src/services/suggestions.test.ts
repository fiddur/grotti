import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { bought, stock, thing, thingName } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeList } from '../testing/people.ts'

const buy = ({ db, household_id }: House, name: string, days: string[], more: object = {}) => {
  for (const day of days) {
    db.insert(bought)
      .values({
        id: `${name} ${day}`,
        household_id,
        name,
        name_key: name.toLowerCase(),
        at: `${day}T12:00:00.000Z`,
        ...more,
      })
      .run()
  }
}

const milkIn = (house: House) => {
  const { db, household_id } = house
  db.insert(thing)
    .values({ id: 'milk', household_id, seq: 1, name: 'Mjölk', name_key: 'mjölk', written: {} })
    .run()
  db.insert(stock).values({ id: 's', thing_id: 'milk', level: 'some', amount: 2, unit: 'l' }).run()
  buy(house, 'Mjölk', ['2026-12-01', '2026-12-08', '2026-12-15'], { thing_id: 'milk' })
}

describe('suggestions', () => {
  it('are for everyone on the list', async () => {
    expect(await whoMay('suggest_things', ({ list_id }) => ({ list_id }))).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'yes',
      stranger: 'not_found',
    })
  })

  it('are what is bought often and not on the list, with what is at home', async () => {
    const house = openHouse()
    const { ask, maja, list_id } = house
    milkIn(house)
    buy(house, 'Bröd', ['2026-12-01', '2026-12-08'])
    buy(house, 'Te', ['2026-12-01'])
    await ask(maja, 'add_items', { list_id, items: [{ name: 'bröd' }] })

    expect((await ask(maja, 'suggest_things', { list_id })).suggestions).toEqual([
      {
        name: 'Mjölk',
        thing_id: 'milk',
        item_id: null,
        on_list: [],
        bought_every_days: 7,
        level: 'some',
        at_home: [{ amount: 2, unit: 'l' }],
      },
      expect.objectContaining({ name: 'Te', thing_id: null, bought_every_days: null, level: null }),
    ])
  })

  it('fit what someone has started to write, the start of the name first', async () => {
    const house = openHouse()
    const { ask, maja, list_id } = house
    milkIn(house)
    buy(house, 'Laktosfri mjölk', ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
    buy(house, 'Bröd', ['2026-12-01'])
    const { changes } = await ask(maja, 'add_items', {
      list_id,
      items: [{ name: 'Mjöl', amount: 2, unit: 'kg' }],
    })
    const { suggestions } = await ask(maja, 'suggest_things', { list_id, q: ' MJÖ' })

    expect(suggestions.map(({ name }) => name)).toEqual(['Mjölk', 'Mjöl', 'Laktosfri mjölk'])
    expect(suggestions[1]).toMatchObject({ item_id: changes[0]?.id, on_list: [{ amount: 2, unit: 'kg' }] })
  })

  it('tell a guest nothing about the household', async () => {
    const house = openHouse()
    const { ask, maja, nils, list_id } = house
    milkIn(house)
    expect((await ask(nils, 'suggest_things', { list_id })).suggestions).toEqual([])
    expect((await ask(nils, 'suggest_things', { list_id, q: 'mj' })).suggestions).toEqual([])

    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    expect((await ask(nils, 'suggest_things', { list_id, q: 'mj' })).suggestions).toEqual([
      expect.objectContaining({ name: 'Mjölk', bought_every_days: null, level: null, at_home: [] }),
    ])
  })

  it('tell an app what is at home only with the right to read the pantry', async () => {
    const house = openHouse()
    const { ask, deps, elin, list_id, household_id } = house
    milkIn(house)
    const levelFor = async (rights: Parameters<typeof makeApp>[2]['rights'], households: string[]) => {
      const app = makeApp(deps, elin, { rights, lists: [list_id], households })

      return (await ask(app, 'suggest_things', { list_id })).suggestions.map(({ level }) => level)
    }

    expect(await levelFor(['lists:read'], [household_id])).toEqual([null])
    expect(await levelFor(['lists:read', 'pantry:read'], [])).toEqual([])
    expect(await levelFor(['lists:read', 'pantry:read'], [household_id])).toEqual(['some'])
  })

  it('tell an app nothing about what was bought on lists that it was not given', async () => {
    const house = openHouse()
    const { ask, deps, elin, list_id, household_id } = house
    const other = makeList(deps, { maker: elin, household_id })
    buy(house, 'Te', ['2026-12-01'], { list_id })
    buy(house, 'Present till Maja', ['2026-12-01'], { list_id: other })
    const namesFor = async (lists: string[] | 'every', households: string[] = []) => {
      const app = makeApp(deps, elin, { rights: ['lists:read'], lists, households })

      return (await ask(app, 'suggest_things', { list_id })).suggestions.map(({ name }) => name).toSorted()
    }

    expect(await namesFor([list_id])).toEqual(['Te'])
    expect(await namesFor([list_id, other])).toEqual(['Present till Maja', 'Te'])
    expect(await namesFor('every')).toEqual(['Present till Maja', 'Te'])
    expect(await namesFor([list_id], [household_id])).toEqual(['Present till Maja', 'Te'])
  })

  it('know a thing by its other names', async () => {
    const house = openHouse()
    const { ask, db, maja, list_id } = house
    milkIn(house)
    db.insert(thingName)
      .values({ thing_id: 'milk', name: 'Standardmjölk', name_key: 'standardmjölk', position: 0 })
      .run()

    expect((await ask(maja, 'suggest_things', { list_id, q: 'stand' })).suggestions).toEqual([
      expect.objectContaining({ name: 'Mjölk', thing_id: 'milk', level: 'some', bought_every_days: 7 }),
    ])
  })

  it('are one for each thing, also when they are called the same in the language of the list', async () => {
    const { ask, elin, list_id, household_id } = openHouse()
    const milk = [{ lang: 'en' as const, name: 'Milk' }]
    const things = ['Lättmjölk', 'Mellanmjölk'].map((name) => ({ name, lang_names: milk }))
    await ask(elin, 'add_things', { household_id, things })
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    const suggested = async (q: string) =>
      (await ask(elin, 'suggest_things', { list_id, q })).suggestions.map(({ name, thing_name }) =>
        [name, thing_name ?? ''].join(' '),
      )

    expect(await suggested('mellan')).toEqual(['Milk Mellanmjölk'])
    expect((await suggested('milk')).toSorted()).toEqual(['Milk Lättmjölk', 'Milk Mellanmjölk'])
  })

  it('on a list of one’s own come from what was bought there', async () => {
    const house = openHouse()
    const { ask, deps, elin, nils } = house
    milkIn(house)
    buy(house, 'Te', ['2026-12-01'], { household_id: null, account_id: elin.id })
    const own = makeList(deps, { maker: elin, guests: [nils] })
    const namesFor = async (who: typeof elin) =>
      (await ask(who, 'suggest_things', { list_id: own })).suggestions.map(({ name }) => name)

    expect(await namesFor(elin)).toEqual(['Te'])
    expect(await namesFor(nils)).toEqual([])
  })
})
