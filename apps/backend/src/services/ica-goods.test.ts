import { describe, expect, it } from 'vitest'

import { openHouse } from '../testing/house.ts'
import { makeIca } from '../testing/ica.ts'
import { makeList } from '../testing/people.ts'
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
  const goods = [{ name: 'Mjölk', parentId: 10 }, { name: 'Ägg', parentId: 10 }, { id: 3 }, 'Smör']
  const namesFrom = (answer: unknown) =>
    goodsAtIca(() => Promise.resolve({ status: 200, body: JSON.stringify(answer) }))

  it.each([
    ['a list', goods],
    ['a list in a field', { latestChange: 'x', articles: goods }],
    ['a list beside a shorter one', { articleGroups: [{ name: 'Mejeri' }], articles: goods }],
  ])('can be %s', async (_, answer) => {
    expect(await namesFrom(answer)).toEqual(['Mjölk', 'Ägg'])
  })

  it.each([
    ['nothing', []],
    ['no names', { articles: [{ id: 1 }] }],
    ['a text', 'nej'],
  ])('is refused when it has %s', async (_, answer) => {
    await expect(namesFrom(answer)).rejects.toThrow('ICA does not answer as it should')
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

    expect(await unknown()).toEqual([{ item_id: item?.id, name: 'Grottipåse' }])
    await ask(elin, 'update_item', { list_id, item_id: item?.id ?? '', name: 'Bananer' })
    await later(1000)
    await later(5000)
    expect(there.rows.find((row) => row['productName'] === 'Bananer')).toMatchObject({ articleGroupId: 5 })
    expect(await unknown()).toEqual([])
  })

  it('is not told about anything when ICA has stopped sorting', async () => {
    const { ask, elin, ica, list_id, link } = openServer()
    ica.held.leaves_out = 'articleGroupId'
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Grottipåse' }] })
    await link()

    expect((await ask(elin, 'get_ica_status', {})).links[0]?.not_placed).toEqual([])
  })
})
