import type { InputOf, Item, Right } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { connection, item, need, needBought, needSet, notice } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList } from '../testing/people.ts'
import { newId } from '../tokens.ts'
import { lastSeq } from './changes.ts'
import { prune } from './prune.ts'

type Needs = InputOf<'replace_needs'>['needs']

const NOW = Date.parse('2026-12-27T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const rights: Right[] = ['lists:write', 'pantry:write', 'people:act']

const sageBurnerFor = ({ deps, elin }: House, name = 'Sage Burner') =>
  makeApp(deps, elin, { rights, lists: 'every', households: 'every', name, kind: 'key' })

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
    expect(await send(nils)).toBe('not_allowed')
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

  it('is an app of a guest only on a list without a household, since it tells what is at home', async () => {
    const { deps, elin, nils, list_id, answerTo } = openHouse()
    const app = makeApp(deps, nils, { rights, lists: 'every' })
    const shared = makeList(deps, { maker: elin, guests: [nils] })

    expect(await answerTo(app, 'replace_needs', { list_id: shared, needs: [rice(1)] })).toBe('yes')
    expect(await answerTo(app, 'replace_needs', { list_id, needs: [rice(1)] })).toBe('not_allowed')
  })

  it('is left behind when the list comes to a household that whoever let the app in is not in', async () => {
    const house = openHouse()
    const { ask, answerTo, deps, elin, nils, household_id } = house
    const list_id = makeList(deps, { maker: elin, guests: [nils] })
    const given = { rights, lists: 'every' as const, kind: 'key' as const, name: 'Sage Burner' }
    const app = makeApp(deps, nils, given)
    const list = async () => ask(elin, 'get_list', { list_id })
    await ask(app, 'replace_needs', { list_id, needs: [rice(5)] })
    expect((await list()).list.fed_by).toMatchObject([{ name: 'Sage Burner' }])

    await ask(elin, 'set_list_household', { list_id, household_id })
    expect((await list()).list.fed_by).toEqual([])
    expect(await answerTo(app, 'replace_needs', { list_id, needs: [rice(6)] })).toBe('not_allowed')
    await ask(makeApp(deps, elin, given), 'replace_needs', { list_id, needs: [rice(5)] })
    expect((await list()).items.map(({ to_buy }) => to_buy)).toEqual([[{ amount: 5, unit: 'kg' }]])
  })

  it('can still be taken away by an app that may no longer send it', async () => {
    const { ask, deps, elin, nils, household_id } = openHouse()
    const list_id = makeList(deps, { maker: elin, guests: [nils] })
    const app = makeApp(deps, nils, { rights, lists: 'every' })
    await ask(app, 'replace_needs', { list_id, needs: [rice(5)] })
    await ask(elin, 'set_list_household', { list_id, household_id })

    await ask(app, 'replace_needs', { list_id, needs: [] })
    expect((await ask(elin, 'get_list', { list_id })).items).toEqual([])
  })

  it('does not tell a guest what is at home when they give it the name of something else', async () => {
    const { ask, elin, nils, list_id, send, the, haveAtHome } = openBurn()
    await haveAtHome('Kaviar', 3, 'kg')
    await send([rice(5)])
    const { id: item_id } = await the('Ris')
    await ask(nils, 'update_item', { list_id, item_id, name: 'Kaviar' })
    expect((await the('Kaviar')).to_buy).toEqual([{ amount: 5, unit: 'kg' }])

    await ask(nils, 'update_item', { list_id, item_id, name: 'Ris' })
    await ask(elin, 'update_item', { list_id, item_id, name: 'Kaviar' })
    expect((await the('Kaviar')).to_buy).toEqual([{ amount: 2, unit: 'kg' }])
  })

  it('is refused with the same key twice, or a list that is deleted', async () => {
    const { ask, answerTo, app, deps, elin, maja, clock, db, list_id, items } = openBurn()
    const twice = [rice(1), { ...rice(2), name: 'Bulgur' }]
    expect(await answerTo(app, 'replace_needs', { list_id, needs: twice })).toBe('bad_request')
    expect(await items()).toEqual([])
    await ask(elin, 'delete_list', { list_id })
    const change = { id: newId(), made_at: new Date(clock.now).toISOString(), seen: 0 }
    expect(await answerTo(app, 'replace_needs', { list_id, needs: [] })).toBe('deleted')
    const majas = makeApp(deps, maja, { rights, lists: 'every' })
    expect(await answerTo(majas, 'replace_needs', { list_id, needs: [], change })).toBe('deleted')
    expect(db.select().from(notice).all()).toEqual([])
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
    const { ask, elin, app, list_id, send, shown, buyAndClear } = house
    await send([rice(5), { key: 'beans', name: 'Bönor', amount: 2, unit: 'kg' }])
    await buyAndClear('Bönor')
    const early = sageBurnerFor(house)
    await ask(early, 'replace_needs', { list_id, needs: [rice(1)] })
    expect((await shown())[0]?.left).toBe('6 kg')
    await ask(early, 'replace_needs', { list_id, needs: [] })
    await ask(elin, 'disconnect_app', { app_id: early.id })
    await ask(elin, 'disconnect_app', { app_id: app.id })
    expect((await shown())[0]?.left).toBe('5 kg')

    await ask(sageBurnerFor(house), 'replace_needs', {
      list_id,
      needs: [rice(4), { key: 'beans', name: 'Bönor', amount: 2, unit: 'kg' }],
    })
    expect((await shown()).map(({ name, left }) => [name, left])).toEqual([['Ris', '4 kg']])
  })

  it('is taken over by a new key for the same app, also when the old one is taken away last', async () => {
    const house = openBurn()
    const { ask, db, elin, app, list_id, send, shown, buyAndClear } = house
    const needs = [rice(5), { key: 'beans', name: 'Bönor', amount: 2, unit: 'kg' }]
    await send([...needs, { key: 'oil', name: 'Olja', amount: 1, unit: 'l' }])
    await buyAndClear('Bönor')
    const fresh = sageBurnerFor(house)
    const resend = async (all: Needs) =>
      (await ask(fresh, 'replace_needs', { list_id, needs: all })).changes.length
    await resend(needs)
    expect((await shown()).map(({ name, left }) => [name, left])).toEqual([
      ['Bönor', '2 kg'],
      ['Olja', '1 l'],
      ['Ris', '10 kg'],
    ])

    await ask(elin, 'disconnect_app', { app_id: app.id })
    await resend(needs)
    expect((await shown()).map(({ name, left }) => [name, left])).toEqual([
      ['Bönor', 'enough'],
      ['Ris', '5 kg'],
    ])
    expect(await resend(needs)).toBe(0)
    expect(db.select().from(needSet).all()).toHaveLength(1)

    await resend([])
    expect(await shown()).toEqual([])
  })

  it('tells those who follow the list what a new key takes over that an old one had bought', async () => {
    const house = openBurn()
    const { ask, app, elin, list_id, send, buyAndClear, the } = house
    await send([rice(2)])
    await buyAndClear('Ris')
    await send([])
    const newer = sageBurnerFor(house)
    await ask(newer, 'replace_needs', { list_id, needs: [rice(2)] })
    expect((await the('Ris')).enough).toBe(false)
    await ask(elin, 'disconnect_app', { app_id: app.id })
    const { seen: after } = await ask(elin, 'get_list', { list_id })

    const answer = await ask(newer, 'replace_needs', { list_id, needs: [rice(2)] })
    expect(answer.changes).toMatchObject([{ kind: 'item', item: { name: 'Ris', enough: true } }])
    const { changes, seen } = await ask(elin, 'get_changes', { after })
    expect(answer.seen).toBeLessThanOrEqual(seen)
    expect((await the('Ris')).enough).toBe(true)
    expect(changes).toContainEqual(
      expect.objectContaining({ kind: 'item', item: expect.objectContaining({ name: 'Ris', enough: true }) }),
    )
  })

  it('keeps apart what a new key for the same app means by another name', async () => {
    const house = openBurn()
    const { ask, elin, app, list_id, send, shown, buyAndClear } = house
    await send([{ key: 'one', name: 'Bönor', amount: 2, unit: 'kg' }])
    await buyAndClear('Bönor')
    const fresh = sageBurnerFor(house)
    const needs = [{ key: 'one', name: 'Ris', amount: 5, unit: 'kg' }]
    await ask(fresh, 'replace_needs', { list_id, needs })
    await ask(elin, 'disconnect_app', { app_id: app.id })
    await ask(fresh, 'replace_needs', { list_id, needs })

    expect(await shown()).toEqual([{ name: 'Ris', total: '5 kg', left: '5 kg' }])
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

  it.each([
    { how: 'down and up again', later: [[rice(3)], [rice(5)]] },
    { how: 'away and back', later: [[], [rice(5)]] },
    { how: 'to the same in another unit', later: [[{ ...rice(5000), unit: 'g' }], [rice(5)]] },
    { how: 'to no amount and back', later: [[{ key: 'rice/thursday', name: 'Ris' }], [rice(5)]] },
    { how: 'away and back as less', later: [[], [rice(2)], []] },
  ])('stays bought when the meal changes $how', async ({ later }) => {
    const { send, buyAndClear, items } = openBurn()
    await send([rice(5)])
    await buyAndClear('Ris')
    for (const needs of later) {
      await send(needs)
      expect(await items()).toEqual([])
    }
  })

  it('is enough for more when the pantry has the rest', async () => {
    const { ask, elin, send, buyAndClear, haveAtHome, items, shown } = openBurn()
    const thing_id = await haveAtHome('Ris', 2, 'kg')
    await send([rice(5)])
    await buyAndClear('Ris')
    await ask(elin, 'set_stock', { thing_id, place_id: null, level: 'some', amount: 4, unit: 'kg' })
    await send([rice(6)])
    expect(await items()).toEqual([])
    await send([rice(8)])

    expect(await shown()).toEqual([{ name: 'Ris', total: '8 kg', left: '1 kg' }])
  })

  it('is on the same item when a meal that had been cancelled comes back as more', async () => {
    const { send, buyAndClear, the, shown } = openBurn()
    await send([rice(5)])
    const id = await buyAndClear('Ris')
    await send([rice(7)])
    await send([])
    expect(await shown()).toEqual([])
    await send([rice(7)])

    expect(await shown()).toEqual([{ name: 'Ris', total: '7 kg', left: '2 kg' }])
    expect(await the('Ris')).toMatchObject({ id, kept: null })
  })

  it('still counts when what was bought is commented on after its need has moved', async () => {
    const { ask, elin, nils, list_id, send, buyAndClear, items } = openBurn()
    await send([rice(5)])
    const item_id = await buyAndClear('Ris')
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Ris', amount: 1, unit: 'kg' }] })
    await send([rice(7)])
    const left = async () =>
      (await items())
        .filter(({ parts }) => parts.length > 0)
        .map(({ to_buy }) => to_buy.map((one) => one.amount))
    expect(await left()).toEqual([[3]])
    await ask(nils, 'add_comment', { item_id, text: 'Det var fel ris' })

    expect(await left()).toEqual([[3]])
  })

  it('is forgotten when nobody has needed it for a month', async () => {
    const { send, buyAndClear, clock, db, deps, shown } = openBurn()
    await send([rice(5)])
    await buyAndClear('Ris')
    await send([])
    await send([])
    clock.now += 20 * DAY
    prune(db, deps.now())
    expect(db.select().from(needBought).all()).toHaveLength(1)
    clock.now += 20 * DAY
    prune(db, deps.now())
    expect(db.select().from(needBought).all()).toEqual([])
    await send([rice(5)])

    expect(await shown()).toEqual([{ name: 'Ris', total: '5 kg', left: '5 kg' }])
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

  it('without an amount does not count for what another app needs an amount of', async () => {
    const house = openBurn()
    const { ask, db, list_id, send, buyAndClear, shown } = house
    const byggvir = sageBurnerFor(house, 'Byggvir')
    const sendOther = (needs: Needs) => ask(byggvir, 'replace_needs', { list_id, needs })
    await send([{ key: 'coffee', name: 'Kaffe' }])
    await sendOther([{ key: 'cake', name: 'Kaffe' }])
    await buyAndClear('Kaffe')
    await sendOther([{ key: 'cake', name: 'Kaffe' }])
    expect(await shown()).toEqual([])
    await sendOther([{ key: 'cake', name: 'Kaffe', amount: 5, unit: 'kg' }])

    expect(await shown()).toEqual([{ name: 'Kaffe', total: '5 kg', left: '5 kg' }])
    expect(db.select().from(needBought).all()).toEqual([])
  })

  it('stays when another app needs more, and both are on the item', async () => {
    const house = openBurn()
    const { ask, list_id, send, buyAndClear, shown } = house
    await send([rice(5)])
    await buyAndClear('Ris')
    await ask(sageBurnerFor(house, 'Byggvir'), 'replace_needs', { list_id, needs: [rice(2)] })

    expect(await shown()).toEqual([{ name: 'Ris', total: '7 kg', left: '2 kg' }])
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
    const { ask, db, elin, list_id, clock, deps, send, buyAndClear, items } = openBurn()
    await send([rice(5), { key: 'beans', name: 'Bönor' }])
    await buyAndClear('Ris')
    clock.now += 40 * DAY
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Bönor' }] })
    prune(db, deps.now())
    await send([rice(5), { key: 'beans', name: 'Bönor' }])
    expect((await items()).map(({ name }) => name)).toEqual(['Bönor'])

    await ask(elin, 'remove_item', { list_id, item_id: (await items())[0]?.id ?? '' })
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
      kept: { removal: { did: 'needs' }, because: [{ did: 'commented' }] },
    })
    expect(await the('Bönor')).toMatchObject({ kept: null, parts: [], ticks: [{ by: { name: 'Maja Ek' } }] })
    await send([rice(5)])
    expect((await the('Ris')).kept).toBeNull()
  })
})

describe('what the person who connected the app does', () => {
  it('is not known to the app, so it is marked when it is no longer needed', async () => {
    const { ask, send, elin, maja, the } = openBurn()
    await send([rice(5)])
    await ask(elin, 'add_comment', { item_id: (await the('Ris')).id, text: 'Det röda' })
    await send([rice(6)])
    await send([])

    expect((await the('Ris')).kept).toMatchObject({
      removal: { did: 'needs', by: { through: 'Sage Burner' } },
      because: [{ did: 'commented', by: { name: 'Elin Ek', through: null } }],
    })
    expect((await ask(elin, 'list_notices', {})).notices).toMatchObject([{ kind: 'item_kept' }])
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
  })

  it('does not clear what the app added while they had no connection', async () => {
    const { ask, clock, db, send, elin, list_id, the } = openBurn()
    await send([rice(5)])
    const { seen } = await ask(elin, 'get_list', { list_id })
    const { id } = await the('Ris')
    const made = () => ({ id: newId(), made_at: new Date((clock.now += 1000)).toISOString(), seen })
    await send([rice(7)])
    await ask(elin, 'tick_item', { list_id, item_id: id, change: made() })
    await ask(elin, 'clear_ticked', { list_id, item_ids: [id], change: made() })

    expect(await the('Ris')).toMatchObject({
      total: [{ amount: 7 }],
      kept: { removal: { did: 'cleared' }, because: [{ did: 'needs' }] },
    })
    expect(db.select().from(needBought).all()).toEqual([])
  })
})

describe('what nobody needs any more', () => {
  it('is gone without a mark when people have only ticked it', async () => {
    const { ask, send, maja, list_id, buy, buyAndClear, items } = openBurn()
    await send([rice(5)])
    const item_id = await buy('Ris')
    await ask(maja, 'untick_item', { list_id, item_id })
    await send([])
    expect(await items()).toEqual([])

    await send([rice(5)])
    await buyAndClear('Ris')
    await send([rice(7)])
    await send([])
    expect(await items()).toEqual([])
  })

  it('goes from the cart when somebody takes the tick back', async () => {
    const { ask, send, maja, list_id, buy, items } = openBurn()
    await send([rice(5)])
    const item_id = await buy('Ris')
    await send([])
    expect(await items()).toHaveLength(1)
    await ask(maja, 'untick_item', { list_id, item_id })
    await send([])

    expect(await items()).toEqual([])
  })

  it('stays when somebody has chosen to keep it', async () => {
    const { ask, send, maja, the, items } = openBurn()
    await send([rice(5)])
    const { id: item_id } = await the('Ris')
    await ask(maja, 'add_comment', { item_id, text: 'Till frukosten' })
    await send([])
    await ask(maja, 'resolve_kept', { item_id, keep: true })
    await send([])

    expect(await items()).toMatchObject([{ id: item_id, kept: null, parts: [] }])
  })

  it('loses its mark when the app needs it again, also with a new key', async () => {
    const house = openBurn()
    const { ask, app, send, elin, maja, list_id, the } = house
    await send([rice(5)])
    await ask(maja, 'add_comment', { item_id: (await the('Ris')).id, text: 'Det röda' })
    await send([])
    await ask(elin, 'disconnect_app', { app_id: app.id })
    await ask(sageBurnerFor(house), 'replace_needs', { list_id, needs: [rice(5)] })

    expect(await the('Ris')).toMatchObject({ kept: null, comments: [{ text: 'Det röda' }] })
  })
})

describe('two items that turn out to be the same thing', () => {
  const twoNames = async () => {
    const house = openBurn()
    const needs = [rice(5), { ...rice(3, 'rice/friday'), name: 'Rice' }]
    await house.send(needs)
    const stock = [{ amount: 2, unit: 'kg' }]
    const things = [{ name: 'Ris', other_names: ['Rice'], stock }]
    const { household_id } = house

    return {
      ...house,
      needs,
      nameBoth: () => house.ask(house.elin, 'add_things', { household_id, things }),
    }
  }

  it('become one, so that what is at home counts once', async () => {
    const { send, needs, nameBoth, shown } = await twoNames()
    await nameBoth()
    await send(needs)

    expect(await shown()).toMatchObject([{ total: '8 kg', left: '6 kg' }])
    expect(await send(needs)).toEqual([])
  })

  it('become one when more is needed of both, whether they were bought or in the cart', async () => {
    const { send, nameBoth, buy, buyAndClear, shown, needs } = await twoNames()
    await nameBoth()
    await buyAndClear('Ris')
    await buyAndClear('Rice')
    const more = needs.map((one) => ({ ...one, amount: one.amount + 1 }))
    await send(more)
    expect(await shown()).toHaveLength(1)
    expect(await send(more)).toEqual([])

    await buy((await shown())[0]?.name ?? '')
    await send(more.map((one) => ({ ...one, amount: one.amount + 1 })))
    expect(await shown()).toMatchObject([{ total: '12 kg' }])
  })

  it('stay two while one of them is in the cart', async () => {
    const { send, needs, nameBoth, buy, shown } = await twoNames()
    await nameBoth()
    await buy('Rice')
    await send(needs)

    expect(await shown()).toHaveLength(2)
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
