import { describe, expect, it } from 'vitest'

import { openHouse } from '../testing/house.ts'
import { makeIca } from '../testing/ica.ts'
import { makeApp, makeList } from '../testing/people.ts'
import { createIcaRounds } from './ica-rounds.ts'
import { goodsAtIca } from './ica.ts'
import { saveSettings } from './settings.ts'

const MINUTE = 60_000

const DAY = 24 * 60 * MINUTE

const openServer = () => {
  const clock = { at: Date.parse('2026-12-28T08:00:00.000Z') }
  const now = () => new Date(clock.at)
  const ica = makeIca(now)
  const house = openHouse({ now, ask_outside: ica.ask_outside })
  const { deps, db, elin, list_id, ask } = house
  saveSettings(db, { ica_on: true })
  const failures: unknown[] = []
  const rounds = createIcaRounds(deps, (failure) => failures.push(failure))

  const later = async (milliseconds: number) => {
    clock.at += milliseconds
    await rounds.tick()
  }
  const link = async (linked_id = list_id) => {
    const there = ica.add('Hemma')
    await ask(elin, 'connect_ica', { personal_number: ica.person.number, password: ica.person.password })
    await ask(elin, 'link_ica_list', { list_id: linked_id, ica_list_id: there.offlineId })
    await rounds.tick()
    await later(5000)

    return there
  }
  const goods = async (q: string, who = elin) => (await ask(who, 'find_ica_goods', { q })).names
  const suggested = async (q: string, who = elin) =>
    (await ask(who, 'suggest_things', { list_id, q })).suggestions.map(
      ({ name, is_from_ica }) => `${name}${is_from_ica === true ? ' (ICA)' : ''}`,
    )
  const timesRead = () => ica.seen.filter(({ url }) => url.endsWith('/articles')).length

  return { ...house, ica, failures, link, later, goods, suggested, timesRead }
}

describe('what ICA calls its goods', () => {
  it('is read when a list is linked, and then once a week', async () => {
    const { link, later, goods, timesRead, sten } = openServer()
    expect(await goods('mjö')).toEqual([])
    await link()

    expect(await goods('MJÖ')).toEqual(['Mjölk'])
    expect(await goods('grä')).toEqual(['Grädde'])
    expect(await goods('mjö', sten)).toEqual(['Mjölk'])
    await later(6 * DAY)
    expect(timesRead()).toBe(1)
    await later(2 * DAY)
    expect(timesRead()).toBe(2)
    expect(await goods('mjö')).toEqual(['Mjölk'])
  })

  it('does not disturb the link when it cannot be read, and is tried again the next day', async () => {
    const { ask, elin, ica, link, later, goods, failures, timesRead } = openServer()
    ica.held.tells_goods = false
    await link()

    expect(failures).toHaveLength(1)
    expect((await ask(elin, 'get_ica_status', {})).links).toMatchObject([{ state: 'in_step' }])
    await later(5 * MINUTE)
    expect(timesRead()).toBe(1)
    ica.held.tells_goods = true
    await later(DAY)
    expect(await goods('mjö')).toEqual(['Mjölk'])
    expect(failures).toHaveLength(1)
  })

  it('keeps what it had when a later answer cannot be read', async () => {
    const { ica, link, later, goods } = openServer()
    await link()
    ica.held.tells_goods = false
    await later(8 * DAY)

    expect(await goods('mjö')).toEqual(['Mjölk'])
  })

  it('is not told when ICA is turned off', async () => {
    const { db, link, goods, suggested } = openServer()
    await link()
    saveSettings(db, { ica_on: false })

    expect(await goods('mjö')).toEqual([])
    expect(await suggested('mjö')).toEqual([])
  })
})

describe('the answer about goods, which nobody has seen from the real ICA', () => {
  const names = Array.from({ length: 100 }, (_, at) => `Vara ${String(at)}`)
  const goods = [...names.map((name) => ({ name, parentId: 10 })), { id: 3 }, 'Smör']
  const namesFrom = (answer: unknown) =>
    goodsAtIca(() => Promise.resolve({ status: 200, body: JSON.stringify(answer) }))

  it.each([
    ['a list', goods],
    ['a list in a field', { latestChange: 'x', articles: goods }],
    ['a list beside a shorter one', { articleGroups: [{ name: 'Mejeri' }], articles: goods }],
  ])('can be %s', async (_, answer) => {
    expect(await namesFrom(answer)).toEqual(names)
  })

  it.each([
    ['nothing', []],
    ['no names', { articles: [{ id: 1 }] }],
    ['a text', 'nej'],
  ])('is refused when it has %s', async (_, answer) => {
    await expect(namesFrom(answer)).rejects.toThrow('ICA does not answer as it should')
  })

  it.each([
    [
      'departments with goods in them',
      ['Mejeri', 'Bröd'].map((name) => ({ name, articles: goods })),
      'the goods: 2 could be read in 2 × { name: string, articles: 102 × { name: string, parentId: number } }',
    ],
    [
      'goods further in',
      { data: { articles: goods }, at: null, more: [] },
      'the goods: 0 could be read in { data: { articles: 102 × { name: string, parentId: number } }, at: null, more: [] }',
    ],
    [
      'names in another field',
      { articles: names.map((Name) => ({ Name })) },
      'the goods: 0 could be read in { articles: 100 × { Name: string } }',
    ],
  ])('tells its shape, and nothing that is in it, when it has %s', async (_, answer, message) => {
    await expect(namesFrom(answer)).rejects.toMatchObject({ cause: { message } })
  })
})

describe('suggestions on a list that is linked to ICA', () => {
  it('come from the household first, and then from ICA, each name once', async () => {
    const { ask, elin, household_id, link, suggested } = openServer()
    await ask(elin, 'add_things', {
      household_id,
      things: [{ name: 'Mjölkchoklad' }, { name: 'Cream', other_names: ['grädde'] }],
    })
    await link()

    expect(await suggested('mjölk')).toEqual(['Mjölkchoklad', 'Mjölk (ICA)'])
    expect(await suggested('grädde')).toEqual(['Cream'])
  })

  it('are also for a guest on the list, but not on a list without a link or in English', async () => {
    const { ask, deps, elin, nils, list_id, link, suggested } = openServer()
    await link()
    const other = makeList(deps, { maker: elin })

    expect(await suggested('mjö', nils)).toEqual(['Mjölk (ICA)'])
    expect((await ask(elin, 'suggest_things', { list_id: other, q: 'mjö' })).suggestions).toEqual([])
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    expect(await suggested('mjö')).toEqual([])
    await ask(elin, 'update_list', { list_id, lang: 'sv' })
    expect(await suggested('mjö')).toEqual(['Mjölk (ICA)'])
  })
})

describe('what ICA does not know', () => {
  it('is told with the link, until it gets a name that ICA knows', async () => {
    const { ask, elin, list_id, link, later } = openServer()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Grottipåse' }] })
    const there = await link()
    const unknown = async () => (await ask(elin, 'get_ica_status', {})).links[0]?.not_placed
    const item = (await ask(elin, 'get_list', { list_id })).items.find(({ name }) => name === 'Grottipåse')

    expect(await unknown()).toEqual([
      { item_id: item?.id, name: 'Grottipåse', name_there: 'Grottipåse', thing_id: null },
    ])
    await ask(elin, 'update_item', { list_id, item_id: item?.id ?? '', name: 'Bananer' })
    await later(1000)
    await later(5000)
    expect(there.rows.find((row) => row['productName'] === 'Bananer')).toMatchObject({ articleGroupId: 5 })
    expect(await unknown()).toEqual([])
  })

  it.each(['en', 'as_written'] as const)(
    'is told with the thing in the pantry that gave ICA another name than the list shows, %s',
    async (lang) => {
      const { ask, elin, household_id, list_id, link, later } = openServer()
      await ask(elin, 'add_things', {
        household_id,
        things: [
          { name: 'Porridge rice', lang_names: [{ lang: 'sv', name: 'Grötris extra fin' }] },
          { name: 'Grottpåse', lang_names: [{ lang: 'sv', name: 'Mjölk' }] },
        ],
      })
      const [thing] = (await ask(elin, 'find_things', { household_id, q: 'Porridge' })).things
      await ask(elin, 'update_list', { list_id, lang })
      await ask(elin, 'add_items', { list_id, items: [{ name: 'Porridge rice' }, { name: 'Grottpåse' }] })
      await link()
      const unknown = async () => (await ask(elin, 'get_ica_status', {})).links[0]?.not_placed

      expect(await unknown()).toMatchObject([
        { name: 'Porridge rice', name_there: 'Grötris extra fin', thing_id: thing?.id },
      ])
      await ask(elin, 'update_thing', {
        thing_id: thing?.id ?? '',
        lang_names: [{ lang: 'sv', name: 'Grötris' }],
      })
      expect(await unknown()).toEqual([])
      await later(1000)
      await later(5000)
      expect(await unknown()).toEqual([])
      expect((await ask(elin, 'get_list', { list_id })).items.map(({ thing_id }) => thing_id)).toContain(
        thing?.id,
      )
    },
  )

  it('is told with the thing in the pantry when ICA has the main name of one that was merged into it', async () => {
    const { ask, elin, household_id, list_id, link, later } = openServer()
    const { changes } = await ask(elin, 'add_things', {
      household_id,
      things: [{ name: 'Påse', lang_names: [{ lang: 'en', name: 'Cave bag' }] }, { name: 'Grottipåse' }],
    })
    const [thing_id = '', other_id = ''] = changes.map(({ id }) => id)
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Grottipåse' }, { name: 'Mjölk' }] })
    await link()
    await ask(elin, 'merge_things', { thing_id, other_id })
    const unknown = async () => (await ask(elin, 'get_ica_status', {})).links[0]?.not_placed

    expect(await unknown()).toMatchObject([{ name: 'Cave bag', name_there: 'Grottipåse', thing_id }])
    await ask(elin, 'update_thing', { thing_id, lang_names: [{ lang: 'sv', name: 'Bananer' }] })
    await later(1000)
    await later(5000)
    expect(await unknown()).toEqual([])
  })

  it('is told without the thing in the pantry to a guest and an app that do not see the pantry', async () => {
    const { ask, deps, elin, maja, nils, household_id, list_id, link } = openServer()
    await ask(elin, 'add_things', {
      household_id,
      things: [{ name: 'Porridge rice', lang_names: [{ lang: 'sv', name: 'Grötris extra fin' }] }],
    })
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Porridge rice' }, { name: 'Mjölk' }] })
    await link()
    const app = makeApp(deps, elin, { rights: ['lists:read', 'lists:write'], lists: [list_id] })
    const unknown = async (who: typeof elin) => (await ask(who, 'get_ica_status', {})).links[0]?.not_placed

    expect(await unknown(maja)).toMatchObject([{ name: 'Porridge rice', thing_id: expect.any(String) }])
    expect(await unknown(nils)).toMatchObject([{ name: 'Porridge rice', thing_id: null }])
    expect(await unknown(app)).toMatchObject([{ name: 'Porridge rice', thing_id: null }])
    expect((await ask(nils, 'sync_ica_now', { list_id })).not_placed).toMatchObject([{ thing_id: null }])
  })

  it('is changed on the list when it is written there with another name of the thing', async () => {
    const { ask, elin, household_id, list_id, link, later } = openServer()
    await ask(elin, 'add_things', {
      household_id,
      things: [{ name: 'Ris till gröt', other_names: ['Porridge rice', 'Grötris'] }],
    })
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Porridge rice' }, { name: 'Mjölk' }] })
    await link()
    const unknown = async () => (await ask(elin, 'get_ica_status', {})).links[0]?.not_placed
    const item = async () =>
      (await ask(elin, 'get_list', { list_id })).items.find((one) => one.thing_id !== null)
    const before = await item()

    expect(await unknown()).toEqual([
      { item_id: before?.id, name: 'Porridge rice', name_there: 'Porridge rice', thing_id: null },
    ])
    await ask(elin, 'update_item', { list_id, item_id: before?.id ?? '', name: 'Grötris' })
    await later(1000)
    await later(5000)
    expect(await unknown()).toEqual([])
    expect(await item()).toMatchObject({ id: before?.id, thing_id: before?.thing_id, name: 'Grötris' })
  })

  it('is changed on the list when the list and ICA have the same name', async () => {
    const { ask, elin, household_id, list_id, link } = openServer()
    await ask(elin, 'add_things', { household_id, things: [{ name: 'Grottipåse' }] })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Grottipåse' }] })
    await link()
    const status = async () => (await ask(elin, 'get_ica_status', {})).links[0]?.not_placed

    expect(await status()).toMatchObject([{ name_there: 'Grottipåse', thing_id: null }])
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    expect(await status()).toMatchObject([{ name_there: 'Grottipåse', thing_id: expect.any(String) }])
  })

  it('is not told about anything when ICA has stopped sorting', async () => {
    const { ask, elin, ica, list_id, link } = openServer()
    ica.held.leaves_out = 'articleGroupId'
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Grottipåse' }] })
    await link()

    expect((await ask(elin, 'get_ica_status', {})).links[0]?.not_placed).toEqual([])
  })
})
