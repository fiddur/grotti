import type { Change } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'
import type { Someone } from '../testing/people.ts'

import { change, thing } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeList } from '../testing/people.ts'

const following = async ({ ask, list_id }: House, who: Someone) => {
  const { seen } = await ask(who, 'get_list', { list_id })
  const at = { seen }

  return async () => {
    const answer = await ask(who, 'get_changes', { after: at.seen })
    at.seen = answer.seen

    return answer.changes
  }
}

const add = async ({ ask, maja, list_id }: House, name: string) =>
  (await ask(maja, 'add_items', { list_id, items: [{ name }] })).changes[0]?.id ?? ''

const said = (changes: readonly Change[]) => changes.map(({ kind, id }) => [kind, id])

const addThing = ({ db, household_id }: House, id: string) =>
  db.insert(thing).values({ id, household_id, seq: 1, name: id, name_key: id, written: {} }).run()

describe('what has changed', () => {
  it('may be asked by anyone who is signed in', async () => {
    expect(await whoMay('get_changes', () => ({ after: 0 }))).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'yes',
      stranger: 'yes',
    })
  })

  it('is exactly what was missed, as it is now, once for each item', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    await add(house, 'Bröd')
    const missed = await following(house, nils)
    const milk = await add(house, 'Mjölk')
    await ask(elin, 'tick_item', { list_id, item_id: milk })

    const changes = await missed()
    expect(said(changes)).toEqual([['item', milk]])
    expect(changes[0]).toMatchObject({ by: { name: 'Elin Ek' }, item: { ticks: [{}] }, thing: null })
    expect(await missed()).toEqual([])
  })

  it('comes with what is gone, too', async () => {
    const house = openHouse()
    const milk = await add(house, 'Mjölk')
    const missed = await following(house, house.nils)
    await house.ask(house.maja, 'remove_item', { list_id: house.list_id, item_id: milk })

    expect(await missed()).toEqual([
      expect.objectContaining({ item: expect.objectContaining({ removed: expect.anything() }) }),
    ])
  })

  it('counts a change that is sent twice once', async () => {
    const house = openHouse()
    const { ask, maja, elin, list_id } = house
    const missed = await following(house, elin)
    const stamp = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen: 0 }
    const send = () =>
      ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk', amount: 2, unit: 'l' }], change: stamp })

    expect(await send()).toEqual(await send())
    expect(await missed()).toEqual([
      expect.objectContaining({
        item: expect.objectContaining({ total: [{ amount: 2, unit: 'l' }], parts: [expect.anything()] }),
      }),
    ])
  })

  it('comes in parts, and nothing is lost between them', async () => {
    const house = openHouse()
    const ids = []
    for (const name of ['a', 'b', 'c', 'd', 'e']) ids.push(await add(house, name))
    const first = await house.ask(house.nils, 'get_changes', { after: 0, limit: 2 })
    await house.ask(house.maja, 'tick_item', { list_id: house.list_id, item_id: ids[0] ?? '' })
    const second = await house.ask(house.nils, 'get_changes', { after: first.seen, limit: 2 })
    const third = await house.ask(house.nils, 'get_changes', { after: second.seen, limit: 2 })

    expect([first.more, second.more, third.more]).toEqual([true, true, false])
    expect([first, second, third].flatMap(({ changes }) => changes.map(({ id }) => id))).toEqual([
      ...ids,
      ids[0],
    ])
  })

  it('says to start over when the number is too old, or from another time', async () => {
    const house = openHouse()
    await add(house, 'Mjölk')
    await add(house, 'Bröd')
    await add(house, 'Ost')
    house.db.delete(change).where(eq(change.seq, 1)).run()
    house.db.delete(change).where(eq(change.seq, 2)).run()
    const after = async (seen: number) => {
      const { start_over, changes } = await house.ask(house.nils, 'get_changes', { after: seen })

      return [start_over, changes.length]
    }

    expect(await after(1)).toEqual([true, 0])
    expect(await after(2)).toEqual([false, 1])
    expect(await after(3)).toEqual([false, 0])
    expect(await after(4)).toEqual([true, 0])
  })
})

describe('what is told to whom', () => {
  it('never tells a guest or a stranger about the household', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, sten, household_id, list_id } = house
    const missedBy = {
      maja: await following(house, maja),
      nils: await following(house, nils),
    }
    addThing(house, 'flour')
    await ask(elin, 'add_comment', { thing_id: 'flour', text: 'Special' })
    await ask(elin, 'update_household', { household_id, name: 'Eken' })
    const milk = await add(house, 'Mjölk')

    expect(said(await missedBy.maja())).toEqual([
      ['thing', 'flour'],
      ['household', household_id],
      ['item', milk],
    ])
    const forGuest = await missedBy.nils()
    expect(said(forGuest)).toEqual([['item', milk]])
    expect(JSON.stringify(forGuest)).not.toContain(household_id)
    expect((await ask(sten, 'get_changes', { after: 0 })).changes).toEqual([])
    expect(list_id).toEqual(expect.any(String))
  })

  it('tells who loses a list that it is gone, and nothing more', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    const missed = await following(house, nils)
    await add(house, 'Före')
    await ask(elin, 'remove_guest', { list_id, account_id: nils.id })
    await add(house, 'Efter')

    const changes = await missed()
    expect(said(changes)).toEqual([['list_gone', list_id]])
    expect(changes[0]).toMatchObject({ item: null, list: null })
  })

  it('tells everyone when a list is deleted and brought back', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, list_id } = house
    const missedBy = [await following(house, maja), await following(house, nils)]
    await ask(elin, 'delete_list', { list_id })
    for (const missed of missedBy) expect(said(await missed())).toEqual([['list_gone', list_id]])
    await ask(elin, 'restore_list', { list_id })
    for (const missed of missedBy) expect(said(await missed())).toEqual([['list_added', list_id]])
  })

  it('tells a new member about the household and its lists', async () => {
    const house = openHouse()
    const { ask, elin, maja, household_id, list_id } = house
    await add(house, 'Mjölk')
    await ask(elin, 'remove_member', { household_id, account_id: maja.id })
    const { seen } = await ask(maja, 'get_changes', { after: 0 })
    const { token } = await ask(elin, 'create_invite', { to: 'household', household_id })
    await ask(maja, 'accept_invite', { token })

    const { changes } = await ask(maja, 'get_changes', { after: seen })
    expect(said(changes)).toEqual(
      expect.arrayContaining([
        ['household_added', household_id],
        ['list_added', list_id],
      ]),
    )
    expect(changes.some(({ kind }) => kind === 'item')).toBe(false)
  })

  it('tells about a notice, and when it has been dismissed', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    const milk = await add(house, 'Mjölk')
    const { seen } = await ask(elin, 'get_list', { list_id })
    await ask(nils, 'tick_item', { list_id, item_id: milk })
    const missed = await following(house, elin)
    const stamp = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(elin, 'remove_item', { list_id, item_id: milk, change: stamp })

    const told = (await missed()).find(({ kind }) => kind === 'notice')
    expect(told?.notice).toMatchObject({ kind: 'item_kept', name: 'Mjölk', kept: { because: [{}] } })
    await ask(elin, 'dismiss_notice', { notice_id: told?.id ?? '' })
    expect(await missed()).toEqual([expect.objectContaining({ kind: 'notice', id: told?.id, notice: null })])
  })
})

describe('what is told to an app', () => {
  it('is only about the lists that were picked for it', async () => {
    const house = openHouse()
    const { ask, deps, elin, maja, household_id, list_id } = house
    const app = makeApp(deps, maja, { rights: ['lists:read'], lists: [list_id] })
    const missed = await following(house, app)
    const other = makeList(deps, { maker: elin, household_id })
    await ask(maja, 'add_items', { list_id: other, items: [{ name: 'Hemligt' }] })
    await ask(elin, 'create_list', { name: 'Fest', household_id })
    await ask(elin, 'update_household', { household_id, name: 'Eken' })
    const milk = await add(house, 'Mjölk')
    expect(said(await missed())).toEqual([['item', milk]])

    await ask(elin, 'set_list_household', { list_id, household_id: null })
    expect(said(await missed())).toEqual([['list_gone', list_id]])
  })

  it('says when the person picks other lists for it', async () => {
    const house = openHouse()
    const { ask, deps, elin, household_id, list_id } = house
    const other = makeList(deps, { maker: elin, household_id })
    const app = makeApp(deps, elin, { rights: ['lists:read'], lists: [list_id] })
    const missed = await following(house, app)
    const missedByPerson = await following(house, elin)
    await ask(elin, 'update_connected_app', { app_id: app.id, list_ids: [other] })

    expect(said(await missed())).toEqual([
      ['list_added', other],
      ['list_gone', list_id],
    ])
    expect(await missedByPerson()).toEqual([])
  })

  it('has the pantry only with the right to read it', async () => {
    const house = openHouse()
    const { ask, deps, elin, household_id } = house
    const forPantry = makeApp(deps, elin, { rights: ['pantry:read'], households: [household_id] })
    const forLists = makeApp(deps, elin, { rights: ['lists:read'], lists: 'every', households: 'every' })
    addThing(house, 'flour')
    await ask(elin, 'add_comment', { thing_id: 'flour', text: 'Special' })
    const milk = await add(house, 'Mjölk')

    expect(said((await ask(forPantry, 'get_changes', { after: 0 })).changes)).toEqual([['thing', 'flour']])
    expect(said((await ask(forLists, 'get_changes', { after: 0 })).changes)).toEqual([['item', milk]])
  })
})
