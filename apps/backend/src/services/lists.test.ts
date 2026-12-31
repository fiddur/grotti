import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { item, list, listGuest, member, notice } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { NOTHING } from './changes.ts'
import { changingList } from './lists.ts'

const on = ({ list_id }: House) => ({ list_id })

const everyoneOn = { runs: 'yes', member: 'yes', guest: 'yes', stranger: 'not_found' }

const onlyTheMaker = { runs: 'yes', member: 'not_allowed', guest: 'not_allowed', stranger: 'not_found' }

const stampedNow = (seen: number) => ({
  change: { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen },
})

describe('who may do what with a list', () => {
  it('lets everyone on it read it and change its name', async () => {
    expect(await whoMay('get_list', on)).toEqual(everyoneOn)
    expect(await whoMay('update_list', (house) => ({ ...on(house), name: 'Fest' }))).toEqual(everyoneOn)
  })

  it('lets only the one who made it delete it, bring it back and choose who sees it', async () => {
    expect(await whoMay('delete_list', on)).toEqual(onlyTheMaker)
    expect(await whoMay('set_list_household', (house) => ({ ...on(house), household_id: null }))).toEqual(
      onlyTheMaker,
    )
    expect(await whoMay('remove_guest', (house) => ({ ...on(house), account_id: house.nils.id }))).toEqual(
      onlyTheMaker,
    )
    expect(
      await whoMay('restore_list', async (house) => {
        await house.ask(house.elin, 'delete_list', on(house))

        return on(house)
      }),
    ).toEqual(onlyTheMaker)
  })

  it('lets those who run the household do it when the one who made it has left', async () => {
    const { db, deps, elin, maja, household_id, answerTo } = openHouse()
    const olle = makePerson(deps, 'Olle')
    db.insert(member)
      .values({ household_id, account_id: olle.id, role: 'member', joined_at: '2026-01-01T00:00:00Z' })
      .run()
    const list_id = makeList(deps, { maker: olle, household_id })
    expect(await answerTo(elin, 'delete_list', { list_id })).toBe('not_allowed')
    await answerTo(olle, 'leave_household', { household_id })

    expect(await answerTo(maja, 'delete_list', { list_id })).toBe('not_allowed')
    expect(await answerTo(elin, 'delete_list', { list_id })).toBe('yes')
  })

  it('lets a guest leave, and nobody else', async () => {
    expect(await whoMay('leave_list', on)).toEqual({
      runs: 'conflict',
      member: 'conflict',
      guest: 'yes',
      stranger: 'not_found',
    })
  })

  it('makes lists only in households that the person is in', async () => {
    expect(await whoMay('create_list', ({ household_id }) => ({ name: 'Fest', household_id }))).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'not_found',
      stranger: 'not_found',
    })
    expect(await whoMay('create_list', () => ({ name: 'Bara jag', household_id: null }))).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'yes',
      stranger: 'yes',
    })
  })
})

describe('a list', () => {
  it('shows who sees it, how much is left and what happened last', async () => {
    const { ask, elin, maja, nils, list_id, household_id } = openHouse()
    const { changes } = await ask(maja, 'add_items', {
      list_id,
      items: [{ name: 'Mjölk', amount: 2, unit: 'l' }, { name: 'Bröd' }],
    })
    await ask(nils, 'tick_item', { list_id, item_id: changes[0]?.id ?? '' })

    const { lists } = await ask(elin, 'list_lists', {})
    expect(lists).toEqual([
      expect.objectContaining({
        id: list_id,
        household_id,
        seen_as: 'maker',
        can_manage: true,
        left: 1,
        ticked: 1,
        latest: expect.objectContaining({ did: 'ticked', name: 'Mjölk' }),
      }),
    ])
    expect(lists[0]?.people.map(({ name }) => name).toSorted()).toEqual(['Elin Ek', 'Maja Ek', 'Nils Berg'])
    expect(lists[0]?.guests.map(({ person }) => person.name)).toEqual(['Nils Berg'])

    const { lists: forGuest } = await ask(nils, 'list_lists', {})
    expect(forGuest).toEqual([
      expect.objectContaining({ household_id: null, seen_as: 'guest', can_manage: false }),
    ])
  })

  it('comes with the store order of the household, for guests too', async () => {
    const { ask, elin, nils, list_id, household_id } = openHouse()
    await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Frukt' }, { name: 'Bröd' }] })

    const { sections } = await ask(nils, 'get_list', { list_id })
    expect(sections.map(({ name }) => name)).toEqual(['Frukt', 'Bröd'])
  })

  it('takes its items with it to another household, with the sections of the same name', async () => {
    const { ask, deps, elin, maja, household_id, list_id, answerTo } = openHouse()
    const other = makeHousehold(deps, { name: 'Stugan', runs: [elin] })
    const order = { sections: [{ name: 'Frukt' }, { name: 'Bröd' }] }
    const { sections } = await ask(elin, 'set_store_order', { household_id, ...order })
    const { sections: there } = await ask(elin, 'set_store_order', { household_id: other, ...order })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Limpa', section_id: sections[1]?.id }] })

    const moved = await ask(elin, 'set_list_household', { list_id, household_id: other })
    expect(moved.items).toEqual([expect.objectContaining({ name: 'Limpa', section_id: there[1]?.id })])
    expect(await answerTo(maja, 'get_list', { list_id })).toBe('not_found')

    const alone = await ask(elin, 'set_list_household', { list_id, household_id: null })
    expect(alone).toMatchObject({ sections: [], items: [{ section_id: null }] })
  })

  it('finds a usual section of the other household by its name in any language', async () => {
    const { ask, deps, elin, household_id, list_id } = openHouse()
    const other = makeHousehold(deps, { name: 'Stugan', runs: [elin] })
    const named = async (id: string, name: string) => {
      const { sections } = await ask(elin, 'set_store_order', { household_id: id, sections: [{ name }] })

      return sections[0]?.id
    }
    const section_id = await named(household_id, 'Mejeri och ägg')
    const there = await named(other, 'Dairy and eggs')
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk', section_id }] })

    const moved = await ask(elin, 'set_list_household', { list_id, household_id: other })
    expect(moved.items).toEqual([expect.objectContaining({ name: 'Mjölk', section_id: there })])
  })

  it('comes with the labels of the household, and takes them along to another by their names', async () => {
    const { ask, deps, elin, nils, household_id, list_id } = openHouse()
    const other = makeHousehold(deps, { name: 'Stugan', runs: [elin] })
    const set = async (id: string, ...names: string[]) => {
      const labels = names.map((name) => ({ name, emoji: null }))

      return (await ask(elin, 'set_labels', { household_id: id, labels })).labels ?? []
    }
    const labels = await set(household_id, 'Behövs nu', 'Till festen')
    const there = await set(other, 'Till båten', 'Needed now')
    expect((await ask(nils, 'get_list', { list_id })).labels).toEqual(labels)
    const { changes } = await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Te' }] })
    await ask(elin, 'update_item', {
      list_id,
      item_id: changes[0]?.id ?? '',
      add_labels: labels.map(({ id }) => id),
    })

    const moved = await ask(elin, 'set_list_household', { list_id, household_id: other })
    expect(moved.labels).toEqual(there)
    expect(moved.items.map(({ label_ids }) => label_ids)).toEqual([[there[1]?.id], []])

    const alone = await ask(elin, 'set_list_household', { list_id, household_id: null })
    expect(alone).toMatchObject({ labels: [], items: [{ label_ids: [] }, { label_ids: [] }] })
  })

  it('leaves the lists of a guest when they leave or are removed', async () => {
    const { ask, db, elin, nils, list_id, answerTo } = openHouse()
    await ask(nils, 'leave_list', { list_id })
    expect(await answerTo(nils, 'get_list', { list_id })).toBe('not_found')
    expect(db.select().from(listGuest).all()).toEqual([])
    expect(await answerTo(elin, 'remove_guest', { list_id, account_id: nils.id })).toBe('not_found')
  })
})

describe('a deleted list', () => {
  it('is gone for everyone, and can be brought back with everything on it', async () => {
    const { ask, answerTo, elin, maja, nils, list_id } = openHouse()
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await ask(elin, 'delete_list', { list_id })

    expect(await answerTo(nils, 'get_list', { list_id })).toBe('deleted')
    expect(await ask(elin, 'list_lists', {})).toEqual({ lists: [] })
    expect((await ask(elin, 'list_lists', { deleted: true })).lists).toEqual([
      expect.objectContaining({ id: list_id, deleted_at: expect.any(String) }),
    ])
    expect(await ask(maja, 'list_lists', { deleted: true })).toEqual({ lists: [] })

    const back = await ask(elin, 'restore_list', { list_id })
    expect(back.items.map(({ name }) => name)).toEqual(['Mjölk'])
    expect(await answerTo(nils, 'get_list', { list_id })).toBe('yes')
  })

  it('answers a late change with list_gone, and tells whoever deleted it once', async () => {
    const { ask, answerTo, db, elin, nils, list_id } = openHouse()
    const { seen } = await ask(nils, 'get_list', { list_id })
    await ask(elin, 'delete_list', { list_id })

    const late = () => ask(nils, 'add_items', { list_id, items: [{ name: 'Mjölk' }], ...stampedNow(seen) })
    expect((await late()).changes).toEqual([
      expect.objectContaining({ kind: 'list_gone', id: list_id, item: null }),
    ])
    await late()
    expect((await ask(elin, 'list_notices', {})).notices).toEqual([
      expect.objectContaining({ kind: 'deleted_list_changed', name: 'Veckohandling' }),
    ])
    expect(db.select().from(item).all()).toEqual([])
    expect(await answerTo(nils, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })).toBe('deleted')
  })

  it('takes the notice away when the list is brought back', async () => {
    const { ask, elin, nils, list_id } = openHouse()
    const { seen } = await ask(nils, 'get_list', { list_id })
    await ask(elin, 'delete_list', { list_id })
    await ask(nils, 'add_items', { list_id, items: [{ name: 'Mjölk' }], ...stampedNow(seen) })
    expect((await ask(elin, 'list_notices', {})).notices).toHaveLength(1)

    await ask(elin, 'restore_list', { list_id })
    expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
  })

  it('does what has to be done anyway before it says that the list is gone', () => {
    const { deps, db, elin, list_id } = openHouse()
    db.update(list).set({ deleted_at: '2026-12-27T12:00:00.000Z' }).run()
    const now = deps.now()
    const made = { at: now.toISOString(), seen: 0 }
    const call = { deps, now, viewer: elin.viewer(), made, acting_for: null }
    const other = { ...NOTHING, seq: 1, at: made.at, by: null, id: 'flour', household_id: 'h', list_id: null }
    const { changes } = changingList(call, list_id, () => [], {
      whenDeleted: () => [{ ...other, kind: 'thing' }],
    })

    expect(changes.map(({ kind }) => kind)).toEqual(['thing', 'list_gone'])
  })

  it('tells only someone who could bring the list back', async () => {
    const { ask, elin, maja, household_id } = openHouse()
    const { list: party } = await ask(maja, 'create_list', { name: 'Fest', household_id })
    await ask(maja, 'delete_list', { list_id: party.id })
    const change = () => ({ id: crypto.randomUUID(), made_at: '2026-12-27T12:00:00Z', seen: 1 })
    const add = () =>
      ask(elin, 'add_items', { list_id: party.id, items: [{ name: 'Chips' }], change: change() })
    await add()
    expect((await ask(maja, 'list_notices', {})).notices).toHaveLength(1)
    const { seen } = await ask(maja, 'get_changes', { after: 0 })
    await ask(elin, 'remove_member', { household_id, account_id: maja.id })
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
    expect((await ask(maja, 'get_changes', { after: seen })).changes).toContainEqual(
      expect.objectContaining({ kind: 'notice', notice: null }),
    )
    await add()
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
  })

  it('says nothing to someone who changed a list that they deleted themselves', async () => {
    const { ask, db, elin, list_id } = openHouse()
    const { seen } = await ask(elin, 'get_list', { list_id })
    await ask(elin, 'delete_list', { list_id })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }], ...stampedNow(seen) })

    expect(db.select().from(notice).all()).toEqual([])
  })
})

describe('an app', () => {
  it('sees only the lists picked for it, and gets the lists it makes', async () => {
    const { ask, answerTo, deps, elin, household_id, list_id } = openHouse()
    const other = makeList(deps, { name: 'Fest', maker: elin, household_id })
    const app = makeApp(deps, elin, { rights: ['lists:write'], lists: [list_id] })

    expect((await ask(app, 'list_lists', {})).lists.map(({ id }) => id)).toEqual([list_id])
    expect(await answerTo(app, 'get_list', { list_id: other })).toBe('not_found')
    const made = await ask(app, 'create_list', { name: 'Middagar', household_id })
    expect((await ask(app, 'list_lists', {})).lists.map(({ id }) => id).toSorted()).toEqual(
      [list_id, made.list.id].toSorted(),
    )
  })

  it('makes no lists in a household that it knows nothing about', async () => {
    const { ask, answerTo, deps, elin, household_id, list_id } = openHouse()
    const other = makeHousehold(deps, { name: 'Stugan', runs: [elin] })
    const app = makeApp(deps, elin, { rights: ['lists:write'], lists: [list_id] })

    expect(await answerTo(app, 'create_list', { name: 'Fest', household_id: other })).toBe('not_found')
    expect(await answerTo(app, 'set_list_household', { list_id, household_id: other })).toBe('not_found')
    expect((await ask(app, 'create_list', { name: 'Fest', household_id })).list.name).toBe('Fest')
  })

  it('that may only add gets no people, and nothing back about the items', async () => {
    const { ask, answerTo, deps, elin, maja, list_id } = openHouse()
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const app = makeApp(deps, elin, { rights: ['lists:add'], lists: [list_id] })

    expect((await ask(app, 'list_lists', {})).lists).toEqual([
      expect.objectContaining({ left: 1, people: [], guests: [], latest: null, made_by: null }),
    ])
    expect((await ask(app, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })).changes).toEqual([
      expect.objectContaining({ kind: 'item', item: null }),
    ])
    for (const name of ['get_list', 'delete_list', 'leave_list'] as const) {
      expect(await answerTo(app, name, { list_id })).toBe('not_allowed')
    }
  })
})

it('names the other apps that feed a list', async () => {
  const now = new Date('2026-12-27T12:00:00.000Z')
  const { ask, deps, elin, maja, list_id } = openHouse({ now: () => now })
  const app = makeApp(deps, elin, { rights: ['lists:write'], lists: [list_id], name: 'Sage Burner' })
  const fed = async () => (await ask(maja, 'get_list', { list_id })).list.fed_by
  expect(await fed()).toEqual([])
  await ask(app, 'replace_needs', { list_id, needs: [] })
  expect(await fed()).toEqual([{ name: 'Sage Burner', address: null, last_sent_at: now.toISOString() }])

  await ask(elin, 'update_connected_app', { app_id: app.id, list_ids: [] })
  expect(await fed()).toEqual([])
  await ask(elin, 'update_connected_app', { app_id: app.id, list_ids: [list_id] })
  expect(await fed()).toHaveLength(1)

  const twin = makeApp(deps, maja, { rights: ['lists:write'], lists: [list_id], name: 'Sage Burner' })
  await ask(twin, 'replace_needs', { list_id, needs: [] })
  expect(await fed()).toHaveLength(1)
  await ask(maja, 'disconnect_app', { app_id: twin.id })
  expect(await fed()).toHaveLength(1)

  const { seen } = await ask(maja, 'get_list', { list_id })
  await ask(elin, 'disconnect_app', { app_id: app.id })
  expect(await fed()).toEqual([])
  expect((await ask(maja, 'get_changes', { after: seen })).changes).toMatchObject([
    { kind: 'list', id: list_id, list: { fed_by: [] } },
  ])
})
