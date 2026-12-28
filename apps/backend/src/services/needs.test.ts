import type { InputOf, Item, Right } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { connection, item, need, needBought, needSet } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold } from '../testing/people.ts'
import { newId } from '../tokens.ts'
import { lastSeq } from './changes.ts'
import { prune } from './prune.ts'

type Needs = InputOf<'replace_needs'>['needs']

const NOW = Date.parse('2026-12-27T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const rights: Right[] = ['lists:write', 'pantry:write', 'people:act']

const sageBurnerFor = ({ deps, elin }: House, name = 'Sage Burner') =>
  makeApp(deps, elin, { rights, lists: 'every', households: 'every', name })

const openBurn = () => {
  const clock = { now: NOW }
  const house = openHouse({
    now: () => {
      clock.now += 1000

      return new Date(clock.now)
    },
  })
  const { ask, db, elin, maja, household_id, list_id } = house
  const app = sageBurnerFor(house)

  const send = async (needs: Needs, more: Partial<InputOf<'replace_needs'>> = {}) =>
    (await ask(app, 'replace_needs', { list_id, needs, ...more })).changes
  const items = async () => (await ask(elin, 'get_list', { list_id })).items
  const the = async (name: string): Promise<Item> => {
    const found = (await items()).filter((one) => one.name === name)
    const [only] = found
    if (only === undefined || found.length > 1) throw new Error(`There are ${found.length} ${name}`)

    return only
  }
  const shown = async () =>
    (await items())
      .map(({ name, total, to_buy, enough }) => ({
        name,
        total: total.map(({ amount, unit }) => `${amount} ${unit}`).join(),
        left: enough ? 'enough' : to_buy.map(({ amount, unit }) => `${amount} ${unit}`).join(),
      }))
      .toSorted((one, other) => (one.name < other.name ? -1 : 1))
  const buy = async (name: string, who = maja) => {
    const { id: item_id } = await the(name)
    await ask(who, 'tick_item', { list_id, item_id })

    return item_id
  }
  const buyAndClear = async (name: string) => {
    const item_id = await buy(name)
    await ask(maja, 'clear_ticked', { list_id, item_ids: [item_id] })

    return item_id
  }
  const haveAtHome = async (name: string, amount: number, unit: string) => {
    const stock = [{ amount, unit }]
    const { changes } = await ask(elin, 'add_things', { household_id, things: [{ name, stock }] })

    return changes[0]?.id ?? ''
  }

  return { ...house, clock, app, send, items, the, shown, buy, buyAndClear, haveAtHome, db }
}

const rice = (amount: number, key = 'rice/thursday') => ({ key, name: 'Ris', amount, unit: 'kg' })

describe('who may send what is needed', () => {
  it('is an app that somebody who sees the list has let in, never a person', async () => {
    expect(await whoMay('replace_needs', ({ list_id }) => ({ list_id, needs: [] }))).toEqual({
      runs: 'not_allowed',
      member: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
    const house = openHouse()
    const { deps, elin, nils, sten, list_id, answerTo } = house
    const send = async (who: typeof elin, given: Partial<Parameters<typeof makeApp>[2]> = {}) =>
      answerTo(makeApp(deps, who, { rights, lists: 'every', ...given }), 'replace_needs', {
        list_id,
        needs: [rice(1)],
      })

    expect(await send(elin)).toBe('yes')
    expect(await send(nils)).toBe('yes')
    expect(await send(sten)).toBe('not_found')
    expect(await send(elin, { lists: [] })).toBe('not_found')
    expect(await send(elin, { rights: ['lists:read'] })).toBe('not_allowed')
    expect(await send(elin, { kind: 'key' })).toBe('yes')
    expect(await send(elin, { kind: 'phone' })).toBe('not_allowed')
  })

  it('says who asked, when an app sends it for somebody without an account', async () => {
    const { send, the } = openBurn()
    await send([rice(8)], { acting_for: { id: 'ada', name: 'Ada' } })

    expect((await the('Ris')).parts).toMatchObject([
      { kind: 'need', by: { name: 'Ada', kind: 'outside_person', through: 'Sage Burner' } },
    ])
  })

  it('is refused with the same key twice, or a list that is deleted', async () => {
    const { ask, answerTo, app, elin, list_id, items } = openBurn()
    const twice = [rice(1), { ...rice(2), name: 'Bulgur' }]
    expect(await answerTo(app, 'replace_needs', { list_id, needs: twice })).toBe('bad_request')
    expect(await items()).toEqual([])
    await ask(elin, 'delete_list', { list_id })
    expect(await answerTo(app, 'replace_needs', { list_id, needs: [] })).toBe('deleted')
  })
})

describe('what an app needs', () => {
  it('is on the list with what it is for, one item for each thing', async () => {
    const { send, the, haveAtHome, shown } = openBurn()
    await haveAtHome('Ris', 2, 'kg')
    const changes = await send([
      { ...rice(5), label: 'Gryta on Thursday' },
      { key: 'coffee', name: 'Kaffe' },
      { ...rice(3, 'rice/friday'), name: 'ris ', label: 'Biryani on Friday' },
    ])

    expect(changes.map(({ item: one }) => one?.name)).toEqual(['Ris', 'Kaffe'])
    expect(await shown()).toEqual([
      { name: 'Kaffe', total: '', left: '' },
      { name: 'Ris', total: '8 kg', left: '6 kg' },
    ])
    expect(new Set((await the('Ris')).parts.map(({ label }) => label))).toEqual(
      new Set(['Biryani on Friday', 'Gryta on Thursday']),
    )
  })

  it('changes on the list when a meal changes, and leaves what people added', async () => {
    const { ask, send, elin, list_id, shown } = openBurn()
    await ask(elin, 'add_items', {
      list_id,
      items: [{ name: 'Ris', amount: 1, unit: 'kg' }, { name: 'Ljus' }],
    })
    await send([rice(5), { key: 'beans', name: 'Bönor', amount: 2, unit: 'kg' }])
    expect(await shown()).toEqual([
      { name: 'Bönor', total: '2 kg', left: '2 kg' },
      { name: 'Ljus', total: '', left: '' },
      { name: 'Ris', total: '6 kg', left: '6 kg' },
    ])
    await send([rice(3)])
    expect((await shown()).map(({ name, left }) => [name, left])).toEqual([
      ['Ljus', ''],
      ['Ris', '4 kg'],
    ])
    await send([])
    expect((await shown()).map(({ name, left }) => [name, left])).toEqual([
      ['Ljus', ''],
      ['Ris', '1 kg'],
    ])
  })

  it('changes nothing when it is sent again as it was', async () => {
    const { db, send, haveAtHome, buyAndClear } = openBurn()
    await haveAtHome('Olja', 1, 'l')
    const needs = [
      { ...rice(5), label: 'Gryta' },
      { key: 'coffee', name: 'Kaffe', unit: 'pkt' },
      { key: 'oil', name: 'Olja', amount: 3, unit: 'dl' },
    ]
    await send(needs)
    await buyAndClear('Kaffe')
    const before = lastSeq(db)

    expect(await send(needs)).toEqual([])
    expect(lastSeq(db)).toBe(before)
    expect(await send([{ ...rice(5), label: 'Biryani' }, ...needs.slice(1)])).toHaveLength(1)
  })

  it('is kept apart for each app, but shared by everyone who has let the same app in', async () => {
    const house = openBurn()
    const { ask, db, deps, maja, app, list_id, send, shown } = house
    const byggvir = sageBurnerFor(house, 'Byggvir')
    const same = makeApp(deps, maja, { rights, lists: 'every', name: 'Sage Burner' })
    for (const { id } of [app, same]) {
      db.update(connection).set({ client_id: 'https://burn.example.org' }).where(eq(connection.id, id)).run()
    }
    await send([rice(5)])
    await ask(byggvir, 'replace_needs', { list_id, needs: [rice(2)] })
    expect((await shown())[0]?.left).toBe('7 kg')
    await ask(same, 'replace_needs', { list_id, needs: [rice(1)] })
    expect((await shown())[0]?.left).toBe('3 kg')
    expect(db.select().from(needSet).all()).toHaveLength(2)
  })

  it('is taken over by the same app when it has been let in again', async () => {
    const house = openBurn()
    const { ask, db, elin, app, list_id, send, shown, buyAndClear } = house
    await send([rice(5), { key: 'beans', name: 'Bönor', amount: 2, unit: 'kg' }])
    await buyAndClear('Bönor')
    const early = sageBurnerFor(house)
    await ask(early, 'replace_needs', { list_id, needs: [rice(1)] })
    expect((await shown())[0]?.left).toBe('6 kg')
    await ask(early, 'replace_needs', { list_id, needs: [] })
    await ask(elin, 'disconnect_app', { app_id: early.id })
    await ask(elin, 'disconnect_app', { app_id: app.id })
    expect((await shown())[0]?.left).toBe('5 kg')

    db.delete(needSet).where(eq(needSet.app_key, early.id)).run()
    await ask(sageBurnerFor(house), 'replace_needs', {
      list_id,
      needs: [rice(4), { key: 'beans', name: 'Bönor', amount: 2, unit: 'kg' }],
    })
    expect((await shown()).map(({ name, left }) => [name, left])).toEqual([['Ris', '4 kg']])
  })

  it('that is older than what was sent last is left out', async () => {
    const { send, shown, deps } = openBurn()
    const made_at = deps.now().toISOString()
    await send([rice(5)])

    expect(await send([rice(9)], { change: { id: newId(), made_at, seen: 0 } })).toEqual([])
    expect((await shown())[0]?.left).toBe('5 kg')
  })
})

describe('what has been bought', () => {
  it('stays bought when it is cleared, however often the app sends the same', async () => {
    const { send, buyAndClear, items } = openBurn()
    await send([rice(5)])
    await buyAndClear('Ris')
    await send([rice(5)])
    await send([{ ...rice(5), label: 'Another day' }])
    await send([rice(3)])
    await send([rice(3), { key: 'beans', name: 'Bönor' }])

    expect((await items()).map(({ name }) => name)).toEqual(['Bönor'])
  })

  it('is taken off when more is needed, by the same meal or another', async () => {
    const { send, buyAndClear, the, shown } = openBurn()
    await send([rice(5)])
    const id = await buyAndClear('Ris')
    await send([rice(7)])
    expect(await shown()).toEqual([{ name: 'Ris', total: '7 kg', left: '2 kg' }])
    expect(await the('Ris')).toMatchObject({
      id,
      ticks: [],
      kept: null,
      bought: [{ by: { name: 'Maja Ek' }, amount: 5, unit: 'kg' }],
    })
    await buyAndClear('Ris')
    await send([rice(7), rice(4, 'rice/friday')])
    expect(await shown()).toEqual([{ name: 'Ris', total: '11 kg', left: '4 kg' }])
    expect((await the('Ris')).id).toBe(id)
  })

  it('does not come back with what people had added to it', async () => {
    const { ask, send, elin, list_id, buyAndClear, shown } = openBurn()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Ris', amount: 1, unit: 'kg' }] })
    await send([rice(5)])
    await buyAndClear('Ris')
    await send([rice(6)])

    expect(await shown()).toEqual([{ name: 'Ris', total: '6 kg', left: '1 kg' }])
  })

  it('goes back among what is left when it is ticked and more is needed', async () => {
    const { send, buy, the } = openBurn()
    await send([rice(5)])
    await buy('Ris')
    await send([rice(4)])
    expect((await the('Ris')).ticks).toHaveLength(1)
    await send([rice(6)])
    expect(await the('Ris')).toMatchObject({ ticks: [], to_buy: [{ amount: 6 }] })
  })

  it('goes with the need to an item that somebody added meanwhile', async () => {
    const { ask, send, elin, list_id, buyAndClear, shown, items } = openBurn()
    await send([rice(5)])
    const id = await buyAndClear('Ris')
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Ris', amount: 1, unit: 'kg' }] })
    await send([rice(5)])
    expect(await shown()).toEqual([{ name: 'Ris', total: '1 kg', left: '1 kg' }])
    await send([rice(7)])

    expect(await shown()).toEqual([{ name: 'Ris', total: '8 kg', left: '3 kg' }])
    expect((await items()).map((one) => one.id)).not.toContain(id)
  })

  it('counts only for the amount that was known', async () => {
    const { send, buyAndClear, shown } = openBurn()
    await send([{ key: 'coffee', name: 'Kaffe' }])
    await buyAndClear('Kaffe')
    await send([{ key: 'coffee', name: 'Kaffe' }])
    expect(await shown()).toEqual([])
    await send([
      { key: 'coffee', name: 'Kaffe' },
      { key: 'party', name: 'Kaffe', amount: 5, unit: 'kg' },
    ])

    expect(await shown()).toEqual([{ name: 'Kaffe', total: '5 kg', left: '5 kg' }])
  })

  it('counts again when a meal is brought back, but not for another meal', async () => {
    const { send, buyAndClear, shown, db } = openBurn()
    await send([rice(5)])
    await buyAndClear('Ris')
    await send([])
    await send([rice(5, 'rice/friday')])
    expect((await shown())[0]?.left).toBe('5 kg')
    await send([rice(5), rice(5, 'rice/friday')])
    expect((await shown())[0]).toMatchObject({ total: '10 kg', left: '5 kg' })
    expect(db.select().from(need).all()).toHaveLength(2)
  })

  it('is there again when somebody puts it back', async () => {
    const { ask, send, maja, list_id, buyAndClear, shown } = openBurn()
    await send([rice(5)])
    const item_id = await buyAndClear('Ris')
    await ask(maja, 'untick_item', { list_id, item_id })

    expect(await shown()).toEqual([{ name: 'Ris', total: '5 kg', left: '5 kg' }])
  })

  it('stays bought for as long as it is needed, also when the rest is forgotten', async () => {
    const { db, clock, deps, send, buyAndClear, items } = openBurn()
    await send([rice(5), { key: 'beans', name: 'Bönor' }])
    await buyAndClear('Ris')
    clock.now += 40 * DAY
    prune(db, deps.now())
    await send([rice(5), { key: 'beans', name: 'Bönor' }])
    expect((await items()).map(({ name }) => name)).toEqual(['Bönor'])

    await send([])
    clock.now += 40 * DAY
    await send([{ key: 'oil', name: 'Olja' }])
    prune(db, deps.now())
    expect(db.select().from(item).all()).toMatchObject([{ name: 'Olja' }])
  })

  it('is counted by the pantry when it has been put away there', async () => {
    const { ask, send, elin, list_id, buy, shown, haveAtHome, household_id, db } = openBurn()
    const thing_id = await haveAtHome('Ris', 2, 'kg')
    await send([rice(5)])
    const item_id = await buy('Ris')
    await ask(elin, 'put_away', { list_id, items: [{ item_id, amount: 4, unit: 'kg' }] })
    expect(db.select().from(needBought).all()).toEqual([])
    await send([rice(5)])
    expect(await shown()).toEqual([])
    await send([rice(8)])
    expect(await shown()).toEqual([{ name: 'Ris', total: '8 kg', left: '2 kg' }])

    const { things } = await ask(elin, 'get_pantry', { household_id })
    expect(things.map(({ id }) => id)).toEqual([thing_id])
    await ask(elin, 'set_stock', { thing_id, place_id: null, level: 'some', amount: 9, unit: 'kg' })
    expect((await shown())[0]?.left).toBe('enough')
  })
})

describe('what is no longer needed', () => {
  it('is marked when somebody has written on it, and stays when it is in the cart', async () => {
    const { ask, send, maja, the, buy, shown } = openBurn()
    await send([rice(5), { key: 'beans', name: 'Bönor' }, { key: 'oil', name: 'Olja' }])
    await ask(maja, 'add_comment', { item_id: (await the('Ris')).id, text: 'Det röda' })
    await buy('Bönor')
    await send([])

    expect((await shown()).map(({ name }) => name)).toEqual(['Bönor', 'Ris'])
    expect(await the('Ris')).toMatchObject({
      parts: [],
      kept: { removal: { did: 'removed' }, because: [{ did: 'commented' }] },
    })
    expect(await the('Bönor')).toMatchObject({ kept: null, parts: [], ticks: [{ by: { name: 'Maja Ek' } }] })
    await send([rice(5)])
    expect((await the('Ris')).kept).toBeNull()
  })
})

describe('the same key', () => {
  it('stays on the item when somebody has changed its name', async () => {
    const { ask, send, elin, list_id, the, shown } = openBurn()
    await send([rice(5)])
    await ask(elin, 'update_item', { list_id, item_id: (await the('Ris')).id, name: 'Basmatiris' })
    await send([rice(6)])

    expect(await shown()).toEqual([{ name: 'Basmatiris', total: '6 kg', left: '6 kg' }])
  })

  it('goes to another item when the app calls it something else, without what was bought', async () => {
    const { send, buyAndClear, shown, db } = openBurn()
    await send([{ key: 'fat', name: 'Smör', amount: 1, unit: 'kg' }])
    await buyAndClear('Smör')
    await send([{ key: 'fat', name: 'Margarin', amount: 1, unit: 'kg' }])
    expect(await shown()).toEqual([{ name: 'Margarin', total: '1 kg', left: '1 kg' }])
    expect(db.select().from(needBought).all()).toEqual([])
    await send([{ key: 'fat', name: 'Smör', amount: 1, unit: 'kg' }])

    expect(await shown()).toEqual([{ name: 'Smör', total: '1 kg', left: '1 kg' }])
  })

  it('is the same thing whatever it is called, when the thing in the pantry is the same', async () => {
    const { send, haveAtHome, buyAndClear, shown } = openBurn()
    const thing_id = await haveAtHome('Ris', 1, 'kg')
    await send([rice(5)])
    await buyAndClear('Ris')
    await send([{ ...rice(5), thing_id }])
    await send([{ ...rice(5), thing_id, name: 'Rice' }])
    expect(await shown()).toEqual([])
    await send([{ ...rice(6), thing_id, name: 'Rice' }])

    expect(await shown()).toEqual([{ name: 'Ris', total: '6 kg', left: '1 kg' }])
  })

  it('goes by the name when the household has no such thing', async () => {
    const { deps, sten, ask, send, haveAtHome, the } = openBurn()
    const other = makeHousehold(deps, { runs: [sten] })
    const { changes } = await ask(sten, 'add_things', { household_id: other, things: [{ name: 'Guld' }] })
    const thing_id = await haveAtHome('Ris', 1, 'kg')
    await send([
      { ...rice(5), thing_id: changes[0]?.id ?? '' },
      { key: 'x', name: 'Bönor', thing_id: 'gone' },
    ])

    expect([await the('Ris'), await the('Bönor')].map((one) => [one.name, one.thing_id])).toEqual([
      ['Ris', thing_id],
      ['Bönor', null],
    ])
  })
})
