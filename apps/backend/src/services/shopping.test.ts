import type { Item } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { list, shopping } from '../db/schema.ts'
import { openHome } from '../testing/home.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp } from '../testing/people.ts'
import { prune } from './prune.ts'

const everyoneOn = { runs: 'yes', member: 'yes', guest: 'yes', stranger: 'not_found' }

const HOUR = 60 * 60 * 1000

const openedAt = (time: string) => {
  const clock = { now: new Date(time) }
  const home = openHome({ now: () => clock.now })

  return {
    ...home,
    wait: (hours: number) => {
      clock.now = new Date(clock.now.getTime() + hours * HOUR)
    },
    at: () => clock.now.toISOString(),
    pruned: () => prune(home.db, clock.now),
  }
}

const listFor = async ({ ask, list_id }: House, who: House['elin']) =>
  (await ask(who, 'get_list', { list_id })).list

const shoppersFor = async (house: House, who: House['elin']) =>
  (await listFor(house, who)).shopping?.map(({ name }) => name)

const stamped = (seen: number, made_at: string) => ({
  change: { id: crypto.randomUUID(), made_at, seen },
})

const isPutOff = ({ next_time = [] }: Item): boolean => next_time.length > 0

describe('who may shop from a list and leave things for next time', () => {
  it('is everyone on it', async () => {
    const withItem = async ({ ask, maja, list_id }: House) => {
      const { changes } = await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })

      return { list_id, item_id: changes[0]?.id ?? '' }
    }

    expect(await whoMay('put_off_item', withItem)).toEqual(everyoneOn)
    expect(await whoMay('bring_back_item', withItem)).toEqual(everyoneOn)
    expect(await whoMay('start_shopping', ({ list_id }) => ({ list_id }))).toEqual(everyoneOn)
    expect(await whoMay('stop_shopping', ({ list_id }) => ({ list_id }))).toEqual(everyoneOn)
  })
})

describe('leaving something for next time', () => {
  it('shows everyone who did it and when, and leaves it to be bought', async () => {
    const { ask, add, at, elin, itemCalled, list_id, nils, ...house } = openedAt('2026-12-28T14:32:00.000Z')
    await add({ name: 'Mjölk' })
    const { id: item_id } = await itemCalled('Mjölk')
    const before = await listFor({ ...house, ask, list_id, elin, nils }, nils)
    await ask(elin, 'put_off_item', { list_id, item_id })

    expect(await itemCalled('Mjölk', nils)).toMatchObject({
      next_time: [{ by: { name: 'Elin Ek' }, at: at() }],
      ticks: [],
      touches: [{ did: 'added' }],
    })
    const after = await listFor({ ...house, ask, list_id, elin, nils }, nils)
    expect(after).toMatchObject({ left: 1, ticked: 0 })
    expect(after.latest).toEqual(before.latest)

    await ask(nils, 'bring_back_item', { list_id, item_id })
    expect(await itemCalled('Mjölk')).toMatchObject({ next_time: [] })
  })

  it('is over when it is ticked off, and does not come back with it', async () => {
    const { ask, add, elin, itemCalled, list_id } = openHome()
    await add({ name: 'Mjölk' })
    const on = { list_id, item_id: (await itemCalled('Mjölk')).id }
    await ask(elin, 'put_off_item', on)
    await ask(elin, 'tick_item', on)
    await ask(elin, 'untick_item', on)

    expect(await itemCalled('Mjölk')).toMatchObject({ next_time: [], ticks: [] })
  })

  it('tells those who follow the list', async () => {
    const { ask, add, elin, itemCalled, list_id, maja } = openHome()
    await add({ name: 'Mjölk' })
    const { id: item_id } = await itemCalled('Mjölk')
    const { seen } = await ask(maja, 'get_list', { list_id })
    await ask(elin, 'put_off_item', { list_id, item_id })

    expect((await ask(maja, 'get_changes', { after: seen })).changes).toMatchObject([
      { kind: 'item', id: item_id, item: { next_time: [{ by: { name: 'Elin Ek' } }] } },
    ])
  })
})

describe('two rows that become one', () => {
  const openMilk = async () => {
    const home = openHome()
    const { ask, add, itemCalled, list_id, maja } = home
    await add({ name: 'Mjölk' }, { name: 'Milk' })
    const on = async (name: string) => ({ list_id, item_id: (await itemCalled(name)).id })
    const [mjolk, milk] = [await on('Mjölk'), await on('Milk')]
    const { seen } = await ask(maja, 'get_list', { list_id })
    const later = (minutes = 1) => stamped(seen, new Date(Date.now() + minutes * 60_000).toISOString())

    return { ...home, mjolk, milk, later }
  }

  it('are left for next time only if both were', async () => {
    const one = await openMilk()
    await one.ask(one.elin, 'put_off_item', one.mjolk)
    await one.merge(['Mjölk', 'Milk'])
    expect(isPutOff(await one.itemCalled('Mjölk'))).toBe(false)

    const both = await openMilk()
    await both.ask(both.elin, 'put_off_item', both.mjolk)
    await both.ask(both.maja, 'put_off_item', both.milk)
    await both.merge(['Mjölk', 'Milk'])
    expect((await both.itemCalled('Mjölk')).next_time).toHaveLength(2)
  })

  it('are not left for next time by someone who left only one and did not know of the merge', async () => {
    const { ask, itemCalled, later, maja, merge, milk, mjolk } = await openMilk()
    await merge(['Mjölk', 'Milk'])
    await ask(maja, 'put_off_item', { ...milk, ...later(1) })
    expect(isPutOff(await itemCalled('Mjölk'))).toBe(false)

    await ask(maja, 'put_off_item', { ...mjolk, ...later(2) })
    expect(isPutOff(await itemCalled('Mjölk'))).toBe(true)

    await ask(maja, 'bring_back_item', { ...milk, ...later(3) })
    expect(isPutOff(await itemCalled('Mjölk'))).toBe(false)
  })

  it('are out of the way for whoever knows that they are one', async () => {
    const { ask, itemCalled, maja, merge, milk } = await openMilk()
    await merge(['Mjölk', 'Milk'])
    await ask(maja, 'put_off_item', milk)
    expect(isPutOff(await itemCalled('Mjölk'))).toBe(true)

    await ask(maja, 'bring_back_item', milk)
    expect(isPutOff(await itemCalled('Mjölk'))).toBe(false)
  })
})

describe('who is shopping', () => {
  it('is told to everyone on the list until they are done', async () => {
    const house = openedAt('2026-12-28T14:00:00.000Z')
    const { ask, at, elin, list_id, maja, nils, wait } = house
    expect(await listFor(house, nils)).toMatchObject({ shopping: [] })
    expect(await listFor(house, nils)).not.toHaveProperty('shopped_at')

    const { changes } = await ask(elin, 'start_shopping', { list_id })
    expect(changes).toMatchObject([
      { kind: 'list', id: list_id, list: { shopping: [{ name: 'Elin Ek' }], shopped_at: at() } },
    ])
    wait(1)
    await ask(maja, 'start_shopping', { list_id })
    expect(await shoppersFor(house, nils)).toEqual(['Elin Ek', 'Maja Ek'])

    await ask(elin, 'stop_shopping', { list_id })
    expect(await shoppersFor(house, nils)).toEqual(['Maja Ek'])
    expect(await listFor(house, nils)).toMatchObject({ shopped_at: at() })
  })

  it('is no longer told when they have done nothing for 3 hours', async () => {
    const house = openedAt('2026-12-28T14:00:00.000Z')
    const { add, ask, elin, itemCalled, list_id, maja, wait } = house
    await add({ name: 'Mjölk' })
    await ask(elin, 'start_shopping', { list_id })
    wait(2.5)
    await ask(elin, 'tick_item', { list_id, item_id: (await itemCalled('Mjölk')).id })
    wait(2.5)
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Bröd' }] })
    expect(await shoppersFor(house, maja)).toEqual(['Elin Ek'])

    wait(1)
    expect(await shoppersFor(house, maja)).toEqual([])
  })

  it('is not told again when somebody who forgot to say that they were done changes something later', async () => {
    const house = openedAt('2026-12-28T10:00:00.000Z')
    const { add, ask, elin, itemCalled, list_id, maja, wait } = house
    await add({ name: 'Mjölk' })
    await ask(elin, 'start_shopping', { list_id })
    wait(1)
    await ask(elin, 'tick_item', { list_id, item_id: (await itemCalled('Mjölk')).id })
    wait(7)
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Bröd' }] })
    expect(await shoppersFor(house, maja)).toEqual([])

    wait(1)
    await ask(elin, 'start_shopping', { list_id })
    expect(await shoppersFor(house, maja)).toEqual(['Elin Ek'])
  })

  it('is not ended by what a phone says late of an earlier time', async () => {
    const house = openedAt('2026-12-28T10:00:00.000Z')
    const { ask, elin, list_id, maja, wait } = house
    const { seen } = await ask(elin, 'get_list', { list_id })
    wait(2)
    await ask(elin, 'start_shopping', { list_id })
    wait(0.5)
    await ask(elin, 'start_shopping', { list_id, ...stamped(seen, '2026-12-28T10:30:00.000Z') })
    await ask(elin, 'stop_shopping', { list_id, ...stamped(seen, '2026-12-28T11:00:00.000Z') })

    expect(await shoppersFor(house, maja)).toEqual(['Elin Ek'])
  })

  it('is what a phone without a connection says when it is back', async () => {
    const house = openedAt('2026-12-28T14:00:00.000Z')
    const { ask, elin, list_id, maja, wait } = house
    const { seen } = await ask(elin, 'get_list', { list_id })
    wait(1)
    const [began, done] = ['2026-12-28T14:10:00.000Z', '2026-12-28T14:40:00.000Z']
    await ask(elin, 'start_shopping', { list_id, ...stamped(seen, began) })
    expect(await listFor(house, maja)).toMatchObject({
      shopping: [{ name: 'Elin Ek' }],
      shopped_at: began,
    })

    await ask(maja, 'start_shopping', { list_id })
    await ask(maja, 'stop_shopping', { list_id })
    await ask(elin, 'start_shopping', { list_id })
    await ask(elin, 'stop_shopping', { list_id, ...stamped(seen, done) })
    expect(await listFor(house, maja)).toMatchObject({
      shopping: [{ name: 'Elin Ek' }],
      shopped_at: '2026-12-28T15:00:00.000Z',
    })
  })

  it('changes nothing of what has happened on the list', async () => {
    const house = openHome()
    const { add, ask, elin, list_id, maja } = house
    await add({ name: 'Mjölk' })
    const { latest } = await listFor(house, maja)
    await ask(elin, 'start_shopping', { list_id })
    await ask(elin, 'stop_shopping', { list_id })

    expect((await listFor(house, maja)).latest).toEqual(latest)
  })

  it('tells nobody that somebody shopped from a list they had deleted', async () => {
    const { ask, elin, list_id, maja } = openHouse()
    const { seen } = await ask(maja, 'get_list', { list_id })
    await ask(elin, 'delete_list', { list_id })
    const { changes } = await ask(maja, 'start_shopping', {
      list_id,
      ...stamped(seen, new Date().toISOString()),
    })

    expect(changes).toMatchObject([{ kind: 'list_gone', id: list_id }])
    expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
  })

  it('is nothing for an app that may only add', async () => {
    const { ask, deps, elin, list_id, maja } = openHouse()
    const app = makeApp(deps, maja, { rights: ['lists:add'], lists: 'every' })
    await ask(elin, 'start_shopping', { list_id })
    const { lists } = await ask(app, 'list_lists', {})

    expect(lists).toMatchObject([{ shopping: [] }])
    expect(lists[0]).not.toHaveProperty('shopped_at')
  })

  it('is forgotten after a day, but not when somebody last shopped', async () => {
    const { ask, db, elin, list_id, pruned, wait } = openedAt('2026-12-28T14:00:00.000Z')
    await ask(elin, 'start_shopping', { list_id })
    pruned()
    expect(db.select().from(shopping).all()).toHaveLength(1)

    wait(25)
    pruned()
    expect(db.select().from(shopping).all()).toEqual([])
    expect(db.select().from(list).where(eq(list.id, list_id)).get()).toMatchObject({
      shopped_at: '2026-12-28T14:00:00.000Z',
    })
  })
})
