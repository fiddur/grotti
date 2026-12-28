import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'
import type { Someone } from '../testing/people.ts'

import { account, icaConnection } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { openHouse } from '../testing/house.ts'
import { openIcaList } from '../testing/ica-list.ts'
import { makeList } from '../testing/people.ts'
import { icaStatus, linkOf, startLink, stopLink, syncLink, unlinkList } from './ica-links.ts'
import { saveSettings } from './settings.ts'

const doing = { by: null, at: '2026-12-28T08:00:00.000Z' }

const openLinked = (through: (house: House) => Someone = ({ elin }) => elin) => {
  const house = openHouse()
  const { deps, db, list_id } = house
  saveSettings(db, { ica_on: true })
  const owner = through(house)
  db.insert(icaConnection).values({ account_id: owner.id, state: 'connected', connected_at: doing.at }).run()
  const link = (to: string, ica_list_id = 'ICA-1') =>
    startLink(db, { list_id: to, account_id: owner.id, ica_list_id, ica_name: 'Hemma' }, doing)
  const row = () => {
    const found = linkOf(db, list_id)
    if (found === undefined) throw new Error('There is no link')

    return found
  }
  link(list_id)
  const there = openIcaList()

  return { ...house, owner, link, row, there, sync: () => syncLink(deps, row(), there.ica) }
}

const callAs = ({ deps }: House, who: Someone) => ({
  deps,
  now: deps.now(),
  viewer: who.viewer(),
  made: { at: deps.now().toISOString(), seen: 0 },
  acting_for: null,
})

const errorOf = (act: () => unknown): string => {
  try {
    act()

    return 'yes'
  } catch (failure) {
    return refusalIn(failure)?.error ?? String(failure)
  }
}

describe('a link', () => {
  it('waits until it has been in step, and then says when it last sent and fetched', async () => {
    const { db, elin, maja, list_id, ask, sync } = openLinked()
    const [first] = icaStatus(db, elin.viewer()).links
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await sync()
    const [then] = icaStatus(db, elin.viewer()).links

    expect(first).toMatchObject({ state: 'waiting', last_sent_at: null, last_fetched_at: null })
    expect(then).toMatchObject({ list_id, ica_name: 'Hemma', state: 'in_step', through: { id: elin.id } })
    expect(then?.last_sent_at).not.toBeNull()
    expect(then?.last_fetched_at).toBe(then?.last_sent_at)
  })

  it('remembers between the times what both sides had', async () => {
    const { ask, elin, list_id, there, sync } = openLinked()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Bröd' }] })
    await sync()
    there.remove(there.idOf('Mjölk'))
    await sync()

    expect((await ask(elin, 'get_list', { list_id })).items.map(({ name }) => name)).toEqual(['Bröd'])
  })

  it('goes by the name that the list has in ICA now, and tells those who follow it', async () => {
    const { db, elin, there, sync, changesDuring } = openLinked()
    await sync()
    there.list.name = 'Storhandling'
    const told = await changesDuring(sync)
    const again = await changesDuring(sync)

    expect(icaStatus(db, elin.viewer()).links[0]?.ica_name).toBe('Storhandling')
    expect(told).toHaveLength(1)
    expect(again).toEqual([])
  })

  it('waits when ICA does not answer, and carries on afterwards', async () => {
    const { ask, elin, list_id, there, row, sync } = openLinked()
    await sync()
    const { read } = there.ica
    there.ica.read = () => Promise.reject(new Error('No answer'))
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await expect(sync()).rejects.toThrow('No answer')
    const { state } = row()
    there.ica.read = read
    await sync()

    expect(state).toBe('waiting')
    expect(row().state).toBe('in_step')
    expect(there.shown()).toEqual(['Mjölk'])
  })

  it('is shown on the list, and only to those who see the list', async () => {
    const { db, ask, elin, nils, sten, list_id } = openLinked()

    expect((await ask(elin, 'get_list', { list_id })).list.ica_name).toBe('Hemma')
    expect(icaStatus(db, nils.viewer()).links).toHaveLength(1)
    expect(icaStatus(db, sten.viewer()).links).toEqual([])
  })

  it('goes with one list on each side', () => {
    const { deps, elin, list_id, link } = openLinked()
    const other = makeList(deps, { maker: elin })

    expect(errorOf(() => link(list_id, 'ICA-2'))).toBe('conflict')
    expect(errorOf(() => link(other))).toBe('conflict')
    expect(errorOf(() => link(other, 'ICA-2'))).toBe('yes')
  })
})

describe('stopping a link', () => {
  it.each([
    ['the one who made the list', 'elin', 'maja', 'yes'],
    ['the one whose ICA account it uses', 'nils', 'nils', 'yes'],
    ['somebody else in the household', 'maja', 'elin', 'not_allowed'],
    ['a guest', 'nils', 'elin', 'not_allowed'],
    ['a stranger', 'sten', 'elin', 'not_found'],
  ] as const)('%s', (_, who, through, answer) => {
    const house = openLinked((all) => all[through])

    expect(errorOf(() => unlinkList(callAs(house, house[who]), house.list_id))).toBe(answer)
    expect(linkOf(house.db, house.list_id) === undefined).toBe(answer === 'yes')
  })

  it('tells everyone on the list, and leaves both lists as they are', async () => {
    const house = openLinked()
    const { ask, elin, list_id, there, sync, changesDuring, db } = house
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await sync()
    const changes = await changesDuring(async () => stopLink(db, list_id, doing))
    const { list, items } = await ask(elin, 'get_list', { list_id })

    expect(changes).toMatchObject([{ kind: 'list', object_id: list_id }])
    expect(list.ica_name).toBeNull()
    expect(items).toHaveLength(1)
    expect(there.shown()).toEqual(['Mjölk'])
  })

  it('happens by itself when the person loses the list', async () => {
    const { ask, elin, nils, list_id, there, sync, db } = openLinked(({ nils: guest }) => guest)
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await sync()
    await ask(nils, 'leave_list', { list_id })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Bröd' }] })

    expect(await sync()).toBe('cannot_see')
    expect(linkOf(db, list_id)).toBeUndefined()
    expect(there.shown()).toEqual(['Mjölk'])
  })

  it('stops a round that is under way before it changes anything', async () => {
    const { ask, elin, list_id, there, sync, db } = openLinked()
    there.add('Smör')
    there.between.push(() => stopLink(db, list_id, doing))

    expect(await sync()).toBe('stopped')
    expect((await ask(elin, 'get_list', { list_id })).items).toEqual([])
  })

  const stops = {
    'ICA is turned off': ({ ask, sten }: House) => ask(sten, 'update_server_settings', { ica_on: false }),
    'the person is paused': ({ ask, sten, elin }: House) => ask(sten, 'pause_user', { account_id: elin.id }),
  }

  it.each(['ICA is turned off', 'the person is paused'] as const)(
    'changes nothing on either side when %s while it reads',
    async (what) => {
      const linked = openLinked()
      const { ask, maja, list_id, there, sync, row } = linked
      await sync()
      const before = row().state
      await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
      there.add('Smör')
      there.between.push(() => stops[what](linked))

      expect(await sync()).toBe('paused')
      expect([before, row().state]).toEqual(['in_step', 'waiting'])
      expect((await ask(maja, 'get_list', { list_id })).items).toMatchObject([{ name: 'Mjölk' }])
      expect(there.shown()).toEqual(['Smör'])
    },
  )

  it.each(['ICA is turned off', 'the person is paused'] as const)(
    'does not say that it is in step when %s while it sends',
    async (what) => {
      const linked = openLinked()
      const { ask, maja, list_id, there, sync, row } = linked
      await sync()
      await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
      there.between.push(
        () => undefined,
        () => stops[what](linked),
      )

      expect(await sync()).toMatchObject({ is_in_step: false, has_sent: true })
      expect(row().state).toBe('waiting')
    },
  )

  it('asks ICA nothing with the key of somebody who is paused', async () => {
    const linked = openLinked()
    const reads = { count: 0 }
    linked.there.between.push(() => {
      reads.count += 1
    })
    await stops['the person is paused'](linked)

    expect(await linked.sync()).toBe('paused')
    expect(reads.count).toBe(0)
  })

  it('does nothing for somebody who is paused, and starts again afterwards', async () => {
    const { ask, elin, maja, list_id, there, sync, db } = openLinked()
    db.update(account).set({ paused_at: doing.at }).where(eq(account.id, elin.id)).run()
    there.add('Smör')
    const result = await sync()
    const { items } = await ask(maja, 'get_list', { list_id })
    db.update(account).set({ paused_at: null }).where(eq(account.id, elin.id)).run()
    await sync()

    expect(result).toBe('paused')
    expect(items).toEqual([])
    expect((await ask(maja, 'get_list', { list_id })).items).toMatchObject([{ name: 'Smör' }])
  })
})
