import type { Change } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'
import type { Someone } from '../testing/people.ts'

import { change, thing } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList } from '../testing/people.ts'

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
    await ask(elin, 'remove_member', { household_id, account_id: maja.id })
    const { seen } = await ask(maja, 'get_changes', { after: 0 })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    addThing(house, 'flour')
    await ask(elin, 'add_comment', { thing_id: 'flour', text: 'Special' })
    const { token } = await ask(elin, 'create_invite', { to: 'household', household_id })
    await ask(maja, 'accept_invite', { token })

    const { changes } = await ask(maja, 'get_changes', { after: seen })
    expect(said(changes)).toEqual(
      expect.arrayContaining([
        ['household_added', household_id],
        ['list_added', list_id],
      ]),
    )
    expect(changes.some(({ kind }) => kind === 'item' || kind === 'thing')).toBe(false)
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

describe('a list that moves to another household', () => {
  it('is read again by everyone who has it, since the sections are others', async () => {
    const house = openHouse()
    const { ask, deps, elin, nils, list_id } = house
    const app = makeApp(deps, nils, { rights: ['lists:read'], lists: [list_id] })
    for (const household_id of [makeHousehold(deps, { name: 'Stugan', runs: [elin] }), null]) {
      const missedBy = [await following(house, nils), await following(house, app)]
      await ask(elin, 'set_list_household', { list_id, household_id })
      for (const missed of missedBy) expect(said(await missed())).toEqual([['list_added', list_id]])
    }
  })

  it('is told to those who live there, and comes before nothing that they read anyway', async () => {
    const house = openHouse()
    const { ask, deps, elin, maja, sten, list_id } = house
    const other = makeHousehold(deps, { name: 'Stugan', runs: [elin], members: [sten] })
    const { seen } = await ask(sten, 'get_changes', { after: 0 })
    const missed = await following(house, maja)
    await add(house, 'Mjölk')
    await ask(elin, 'set_list_household', { list_id, household_id: other })

    expect(said((await ask(sten, 'get_changes', { after: seen })).changes)).toEqual([['list_added', list_id]])
    expect(said(await missed())).toEqual([['list_gone', list_id]])
  })
})

describe('a notice about something that is no longer seen', () => {
  const keptBy = async (house: House) => {
    const { ask, elin, nils, list_id } = house
    const milk = await add(house, 'Mjölk')
    const { seen } = await ask(elin, 'get_list', { list_id })
    await ask(nils, 'tick_item', { list_id, item_id: milk })
    const stamp = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(elin, 'remove_item', { list_id, item_id: milk, change: stamp })

    return milk
  }

  it('is gone, and so is what others write later', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, list_id } = house
    const milk = await keptBy(house)
    expect((await ask(nils, 'list_notices', {})).notices).toHaveLength(1)
    const missed = await following(house, nils)
    await ask(elin, 'remove_guest', { list_id, account_id: nils.id })
    await ask(maja, 'add_comment', { item_id: milk, text: 'Hemligt' })

    expect((await ask(nils, 'list_notices', {})).notices).toEqual([])
    const changes = await missed()
    expect(changes.map(({ kind, notice }) => [kind, notice])).toEqual([
      ['list_gone', null],
      ['notice', null],
    ])
  })

  it('comes back with the list', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    await keptBy(house)
    const app = makeApp(house.deps, nils, { rights: ['lists:read'], lists: [list_id] })
    const missedBy = [await following(house, nils), await following(house, app)]
    await ask(elin, 'delete_list', { list_id })
    for (const missed of missedBy) await missed()
    await ask(elin, 'restore_list', { list_id })

    for (const missed of missedBy) {
      expect((await missed()).find(({ kind }) => kind === 'notice')?.notice).toMatchObject({ name: 'Mjölk' })
    }
  })

  it('is taken back also when its list was deleted before the household was closed', async () => {
    const house = openHouse()
    const { ask, elin, maja, household_id, list_id } = house
    await ask(elin, 'delete_list', { list_id })
    const stamp = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen: 0 }
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Te' }], change: stamp })
    expect((await ask(elin, 'list_notices', {})).notices).toHaveLength(1)
    await ask(maja, 'leave_household', { household_id })
    const { seen } = await ask(elin, 'get_changes', { after: 0 })
    await ask(elin, 'leave_household', { household_id, and_delete: true })
    const { changes } = await ask(elin, 'get_changes', { after: seen })

    expect(changes.map(({ kind, notice }) => [kind, notice])).toEqual([
      ['household_gone', null],
      ['notice', null],
    ])
  })

  it('is taken back when the household is closed', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, household_id } = house
    await keptBy(house)
    const missed = await following(house, nils)
    await ask(maja, 'leave_household', { household_id })
    await ask(elin, 'leave_household', { household_id, and_delete: true })

    expect((await missed()).map(({ kind, notice }) => [kind, notice])).toEqual([
      ['list_gone', null],
      ['notice', null],
    ])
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
      ['list_gone', list_id],
      ['list_added', other],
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

  it('says what it lost and got when it goes between everything and what was picked', async () => {
    const house = openHouse()
    const { ask, deps, elin, household_id, list_id } = house
    const other = makeList(deps, { maker: elin, household_id })
    const app = makeApp(deps, elin, {
      rights: ['lists:read', 'pantry:read'],
      lists: 'every',
      households: 'every',
    })
    const missed = await following(house, app)
    const update = (input: object) => ask(elin, 'update_connected_app', { app_id: app.id, ...input })

    await update({ list_ids: [list_id] })
    expect(said(await missed())).toEqual([['list_gone', other]])
    await update({ every_list: true })
    expect(said(await missed())).toEqual([['list_added', other]])
    await update({ household_ids: [] })
    expect(said(await missed())).toEqual([
      ['household_gone', household_id],
      ['list_added', list_id],
      ['list_added', other],
    ])
    await update({ every_household: true })
    expect(said(await missed())).toEqual([
      ['household_added', household_id],
      ['list_added', list_id],
      ['list_added', other],
    ])
  })

  it('still says what the person lost when its picks change before it asks', async () => {
    const house = openHouse()
    const { ask, deps, elin, nils, list_id } = house
    const own = makeList(deps, { maker: nils })
    const app = makeApp(deps, nils, { rights: ['lists:read'], lists: 'every' })
    const missed = await following(house, app)
    await ask(elin, 'remove_guest', { list_id, account_id: nils.id })
    await ask(nils, 'update_connected_app', { app_id: app.id, list_ids: [own] })

    expect(said(await missed())).toEqual([['list_gone', list_id]])
  })

  it('says when it gets or loses the right to read', async () => {
    const house = openHouse()
    const { ask, deps, elin, household_id, list_id } = house
    const app = makeApp(deps, elin, {
      rights: ['lists:read', 'households:write'],
      lists: [list_id],
      households: [household_id],
    })
    const missed = await following(house, app)
    const give = (...rights: ('lists:read' | 'pantry:read' | 'households:write')[]) =>
      ask(elin, 'update_connected_app', { app_id: app.id, rights })

    await give('lists:read', 'pantry:read', 'households:write')
    expect(said(await missed())).toEqual([
      ['household_gone', household_id],
      ['household_added', household_id],
      ['list_added', list_id],
    ])
    await give('pantry:read')
    expect(said(await missed())).toEqual([['list_gone', list_id]])
  })

  it('has no notices about items without the right to read lists', async () => {
    const house = openHouse()
    const { ask, deps, elin, nils, household_id, list_id } = house
    const milk = await add(house, 'Mjölk')
    const { seen } = await ask(elin, 'get_list', { list_id })
    await ask(nils, 'add_comment', { item_id: milk, text: 'Hemligt' })
    const stamp = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(elin, 'remove_item', { list_id, item_id: milk, change: stamp })
    const app = makeApp(deps, elin, {
      rights: ['lists:add', 'pantry:read'],
      lists: [list_id],
      households: [household_id],
    })

    expect((await ask(app, 'get_changes', { after: 0 })).changes).toEqual([])
  })

  it('loses a notice also when the person got it again meanwhile', async () => {
    const house = openHouse()
    const { ask, deps, elin, nils, list_id } = house
    const milk = await add(house, 'Mjölk')
    const { seen } = await ask(elin, 'get_list', { list_id })
    await ask(nils, 'tick_item', { list_id, item_id: milk })
    const stamp = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(elin, 'remove_item', { list_id, item_id: milk, change: stamp })
    const app = makeApp(deps, nils, { rights: ['lists:read'], lists: [list_id] })
    const missed = await following(house, app)
    await ask(elin, 'remove_guest', { list_id, account_id: nils.id })
    const { token } = await ask(elin, 'create_invite', { to: 'list', list_id })
    await ask(nils, 'accept_invite', { token })
    await ask(elin, 'delete_list', { list_id })
    await ask(elin, 'restore_list', { list_id })

    expect((await missed()).map(({ kind, notice }) => [kind, notice])).toEqual([
      ['list_gone', null],
      ['notice', null],
    ])
  })

  it('reads its lists again when it gets the pantry that their items are in', async () => {
    const house = openHouse()
    const { ask, deps, elin, household_id, list_id } = house
    const app = makeApp(deps, elin, { rights: ['lists:read', 'pantry:read'], lists: [list_id] })
    const missed = await following(house, app)
    await ask(elin, 'update_connected_app', { app_id: app.id, household_ids: [household_id] })

    expect(said(await missed())).toEqual([
      ['household_added', household_id],
      ['list_added', list_id],
    ])
  })

  it('is asked to read again when the store order changes, unless it hears about the household', async () => {
    const house = openHouse()
    const { ask, deps, elin, maja, nils, household_id, list_id } = house
    const reads = { rights: ['lists:read' as const], lists: [list_id] }
    const [ofMember, ofGuest] = [makeApp(deps, maja, reads), makeApp(deps, nils, reads)]
    const knowing = makeApp(deps, maja, {
      ...reads,
      rights: ['lists:read', 'pantry:read'],
      households: [household_id],
    })
    const missedBy = {
      ofMember: await following(house, ofMember),
      ofGuest: await following(house, ofGuest),
      nils: await following(house, nils),
      knowing: await following(house, knowing),
    }
    await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Bröd' }] })

    expect(said(await missedBy.ofMember())).toEqual([['list_added', list_id]])
    expect(said(await missedBy.ofGuest())).toEqual([['list_added', list_id]])
    expect(said(await missedBy.nils())).toEqual([['list_added', list_id]])
    expect(said(await missedBy.knowing())).toEqual([['household', household_id]])
  })
})

describe('what a write answers', () => {
  it('has the number of its own change only, and never one that somebody else made', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    await add(house, 'Mjölk')

    expect(await ask(nils, 'clear_ticked', { list_id })).toEqual({ changes: [], seen: 0 })
    const { changes, seen } = await ask(elin, 'add_items', { list_id, items: [{ name: 'Te' }] })
    expect(seen).toBe(changes[0]?.seq)
  })
})
