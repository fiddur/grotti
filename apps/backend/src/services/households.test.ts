import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { account, household, label, list, listGuest, member, section, stock, thing } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { readThings } from './things.ts'

const forThoseWhoRunIt = { runs: 'yes', member: 'not_allowed', guest: 'not_found', stranger: 'not_found' }

const forThoseInIt = { runs: 'yes', member: 'yes', guest: 'not_found', stranger: 'not_found' }

describe('a new household', () => {
  it('is run by the one who starts it, and has sections and labels in their language', async () => {
    const { nils, ask } = openHouse()
    const made = await ask(nils, 'create_household', { name: '  Stugan ' })

    expect(made).toMatchObject({
      name: 'Stugan',
      role: 'runs',
      measures: 'kitchen',
      members: [{ person: { id: nils.id }, role: 'runs' }],
      places: [],
    })
    expect(made.sections.map(({ name }) => name).slice(0, 2)).toEqual(['Frukt och grönt', 'Bröd'])
    expect(made.labels?.map(({ name, emoji }) => [name, emoji])).toEqual([
      ['Behövs nu', '❗'],
      ['Om det finns', '👀'],
    ])
    expect((await ask(nils, 'list_households', {})).households).toMatchObject([
      { name: 'Stugan', role: 'runs', people: [{ name: 'Nils Berg' }], list_count: 0 },
    ])
  })

  it('can be used by the app that made it', async () => {
    const { deps, nils, ask } = openHouse()
    const app = makeApp(deps, nils, { rights: ['households:write'] })
    const { id } = await ask(app, 'create_household', { name: 'Stugan' })

    expect((await ask(app, 'get_household', { household_id: id })).name).toBe('Stugan')
  })
})

describe('who may do what in a household', () => {
  const inIt = ({ household_id }: House) => ({ household_id })

  it('lets only those who are in it see it', async () => {
    expect(await whoMay('get_household', inIt)).toEqual(forThoseInIt)
    expect(await whoMay('leave_household', inIt)).toEqual({ ...forThoseInIt, runs: 'conflict' })
  })

  it('lets only those who run it change it', async () => {
    const majaIn = ({ household_id, maja }: House) => ({ household_id, account_id: maja.id })
    for (const answers of [
      await whoMay('update_household', (house) => ({ ...inIt(house), name: 'Eken' })),
      await whoMay('set_member_role', (house) => ({ ...majaIn(house), role: 'runs' })),
      await whoMay('remove_member', majaIn),
      await whoMay('set_store_order', (house) => ({ ...inIt(house), sections: [{ name: 'Bröd' }] })),
      await whoMay('set_labels', (house) => ({
        ...inIt(house),
        labels: [{ name: 'Till festen', emoji: null }],
      })),
      await whoMay('add_place', (house) => ({ ...inIt(house), name: 'Frysen' })),
    ]) {
      expect(answers).toEqual(forThoseWhoRunIt)
    }
  })
})

describe('the people of a household', () => {
  it('always include someone who runs it', async () => {
    const { answerTo, ask, elin, maja, household_id } = openHouse()
    const step_down = { household_id, account_id: elin.id, role: 'member' as const }
    expect(await answerTo(elin, 'set_member_role', step_down)).toBe('conflict')
    expect(await answerTo(elin, 'leave_household', { household_id })).toBe('conflict')

    await ask(elin, 'set_member_role', { household_id, account_id: maja.id, role: 'runs' })
    expect(await answerTo(elin, 'leave_household', { household_id })).toBe('yes')
    expect((await ask(maja, 'get_household', { household_id })).members).toHaveLength(1)
  })

  it('need someone who runs it and can sign in', async () => {
    const { deps, db, answerTo, ask, elin, maja, sten, household_id } = openHouse()
    await ask(elin, 'set_member_role', { household_id, account_id: maja.id, role: 'runs' })
    await ask(sten, 'pause_user', { account_id: maja.id })
    expect(await answerTo(elin, 'leave_household', { household_id })).toBe('conflict')

    const olle = makePerson(deps, 'Olle Ek')
    const eva = makePerson(deps, 'Eva Ek')
    for (const [account_id, joined_at] of [
      [eva.id, '2027-02-01T00:00:00Z'],
      [olle.id, '2027-01-01T00:00:00Z'],
    ] as const) {
      db.insert(member).values({ household_id, account_id, role: 'member', joined_at }).run()
    }
    await ask(sten, 'remove_user', { account_id: elin.id })
    const { members } = await ask(olle, 'get_household', { household_id })
    expect(members.map(({ person, role }) => [person.name, role])).toEqual([
      ['Maja Ek', 'runs'],
      ['Olle Ek', 'runs'],
      ['Eva Ek', 'member'],
    ])
  })

  it('leave a member free to go while the one who runs it is paused', async () => {
    const { deps, db, ask, answerTo, elin, maja, sten, household_id } = openHouse()
    const olle = makePerson(deps, 'Olle Ek')
    const joined_at = '2027-01-01T00:00:00Z'
    db.insert(member).values({ household_id, account_id: olle.id, role: 'member', joined_at }).run()
    await ask(sten, 'pause_user', { account_id: elin.id })
    await ask(sten, 'remove_user', { account_id: olle.id })
    const { members } = await ask(maja, 'get_household', { household_id })
    expect(members.map(({ person, role }) => [person.id, role])).toEqual([
      [elin.id, 'runs'],
      [maja.id, 'member'],
    ])
    expect(await answerTo(maja, 'leave_household', { household_id })).toBe('yes')
  })

  it('can only be changed for someone who is in it', async () => {
    const { answerTo, elin, nils, household_id } = openHouse()
    const someone = { household_id, account_id: nils.id }

    expect(await answerTo(elin, 'remove_member', someone)).toBe('not_found')
    expect(await answerTo(elin, 'set_member_role', { ...someone, role: 'runs' })).toBe('not_found')
    expect(await answerTo(elin, 'remove_member', { household_id, account_id: elin.id })).toBe('conflict')
  })

  it('lose the lists and the pantry when they are removed, and so do their apps', async () => {
    const { deps, db, ask, answerTo, elin, maja, household_id, list_id, changesDuring } = openHouse()
    db.insert(listGuest).values({ list_id, account_id: maja.id, joined_at: '2026-01-01T00:00:00Z' }).run()
    const app = makeApp(deps, maja, {
      rights: ['households:write', 'pantry:read'],
      lists: [list_id],
      households: [household_id],
    })
    expect(app.viewer().connection).toMatchObject({ lists: [list_id], households: [household_id] })

    const remove = () => ask(elin, 'remove_member', { household_id, account_id: maja.id })
    expect(await changesDuring(remove)).toEqual([
      { kind: 'list_gone', object_id: list_id, account_id: maja.id },
      { kind: 'household_gone', object_id: household_id, account_id: maja.id },
      { kind: 'household_gone', object_id: household_id, account_id: maja.id, connection_id: app.id },
      { kind: 'household', object_id: household_id, account_id: null },
      { kind: 'list', object_id: list_id, account_id: null },
    ])
    expect(await answerTo(maja, 'get_household', { household_id })).toBe('not_found')
    expect(app.viewer().connection).toMatchObject({ lists: [], households: [] })
    expect(db.select().from(listGuest).where(eq(listGuest.account_id, maja.id)).all()).toEqual([])
  })

  it('keep the household as long as someone is left, and only delete it when they mean to', async () => {
    const { db, ask, answerTo, elin, maja, nils, household_id, list_id, changesDuring } = openHouse()
    await ask(maja, 'leave_household', { household_id })
    expect(db.select().from(household).all()).toHaveLength(1)

    expect(await answerTo(elin, 'leave_household', { household_id })).toBe('conflict')
    const leave = () => ask(elin, 'leave_household', { household_id, and_delete: true })
    expect(await changesDuring(leave)).toEqual([
      { kind: 'list_gone', object_id: list_id, account_id: elin.id },
      { kind: 'household_gone', object_id: household_id, account_id: elin.id },
      { kind: 'list_gone', object_id: list_id, account_id: nils.id },
    ])
    expect(db.select().from(household).all()).toEqual([])
    expect(db.select().from(list).all()).toEqual([])
  })
})

describe('the store order', () => {
  it('is set as a whole, and things keep the sections that stay', async () => {
    const { db, ask, elin, household_id, changesDuring } = openHouse()
    const { sections } = await ask(elin, 'set_store_order', {
      household_id,
      sections: [{ name: 'Frukt' }, { name: 'Bröd' }, { name: 'Fryst' }],
    })
    const [fruit, bread, frozen] = sections
    if (fruit === undefined || bread === undefined || frozen === undefined) throw new Error('Too few')
    const keep = (id: string, section_id: string) =>
      db
        .insert(thing)
        .values({ id, household_id, seq: 0, name: id, name_key: id, section_id, written: {} })
        .run()
    keep('apple', fruit.id)
    keep('bun', bread.id)

    const lost = await changesDuring(() =>
      ask(elin, 'set_store_order', { household_id, sections: [fruit, frozen] }),
    )
    expect(lost).toContainEqual({ kind: 'thing', object_id: 'bun', account_id: null })
    const changed = await ask(elin, 'set_store_order', {
      household_id,
      sections: [frozen, { id: fruit.id, name: 'Frukt och grönt' }, { name: 'Kassan' }],
    })
    expect(changed.sections.map(({ name }) => name)).toEqual(['Fryst', 'Frukt och grönt', 'Kassan'])
    expect(changed.sections[1]?.id).toBe(fruit.id)
    expect(
      db
        .select()
        .from(thing)
        .all()
        .map(({ id, section_id }) => [id, section_id]),
    ).toEqual([
      ['apple', fruit.id],
      ['bun', null],
    ])
  })

  it('is not changed by someone who had not seen what another just did', async () => {
    const { ask, answerTo, elin, household_id } = openHouse()
    const set = { household_id, sections: [{ name: 'Frukt' }, { name: 'Bröd' }, { name: 'Fryst' }] }
    const { sections: before } = await ask(elin, 'set_store_order', set)
    const [fruit, bread, frozen] = before
    if (fruit === undefined || bread === undefined || frozen === undefined) throw new Error('Too few')
    const move = { household_id, sections: [bread, fruit, frozen], before }
    expect(await answerTo(elin, 'set_store_order', move)).toBe('yes')

    const late = { household_id, sections: [frozen, fruit, bread], before }
    expect(await answerTo(elin, 'set_store_order', late)).toBe('conflict')
    expect(
      await answerTo(elin, 'set_store_order', {
        ...late,
        before: [bread, { ...fruit, name: 'Grönt' }, frozen],
      }),
    ).toBe('conflict')
    expect((await ask(elin, 'get_household', { household_id })).sections).toEqual(move.sections)
    expect(await answerTo(elin, 'set_store_order', { ...late, before: move.sections })).toBe('yes')
  })

  it('takes no sections of another household, and none twice', async () => {
    const { deps, db, answerTo, elin, nils, household_id } = openHouse()
    const other = makeHousehold(deps, { name: 'Stugan', runs: [nils] })
    db.insert(section).values({ id: 'theirs', household_id: other, name: 'Fiske', position: 0 }).run()
    db.insert(section).values({ id: 'ours', household_id, name: 'Bröd', position: 0 }).run()
    const set = (ids: string[]) =>
      answerTo(elin, 'set_store_order', { household_id, sections: ids.map((id) => ({ id, name: id })) })

    expect(await set(['theirs'])).toBe('bad_request')
    expect(await set(['ours', 'ours'])).toBe('bad_request')
    expect(db.select().from(section).where(eq(section.id, 'theirs')).get()?.name).toBe('Fiske')
  })
})

describe('the labels', () => {
  const withLabels = async () => {
    const house = openHouse()
    const { ask, elin, household_id, list_id } = house
    const labels = [
      { name: 'Behövs nu', emoji: '❗' },
      { name: 'Om det finns', emoji: null },
    ]
    const made = await ask(elin, 'set_labels', { household_id, labels })
    const [now, found] = made.labels ?? []
    if (now === undefined || found === undefined) throw new Error('Too few')
    const add = async (name: string, ...ids: string[]) => {
      const { changes } = await ask(elin, 'add_items', { list_id, items: [{ name }] })
      const item_id = changes[0]?.id ?? ''
      if (ids.length > 0) await ask(elin, 'update_item', { list_id, item_id, add_labels: ids })

      return item_id
    }

    return { ...house, now, found, add }
  }

  it('are set as a whole, and one that is taken away goes from the things that have it', async () => {
    const { ask, elin, maja, household_id, list_id, now, found, add, changesDuring } = await withLabels()
    const [milk, tea] = [await add('Mjölk', now.id, found.id), await add('Te', found.id)]
    await add('Bröd')

    const changes = await changesDuring(() => ask(elin, 'set_labels', { household_id, labels: [now] }))
    expect(changes.filter(({ kind }) => kind === 'item').map(({ object_id }) => object_id)).toEqual(
      expect.arrayContaining([milk, tea]),
    )
    expect(changes.filter(({ kind }) => kind === 'item')).toHaveLength(2)

    const party = { name: 'Till festen', emoji: '🎉' }
    const changed = await ask(elin, 'set_labels', { household_id, labels: [party, { ...now, name: 'Nu' }] })
    expect(changed.labels?.map(({ name, emoji }) => [name, emoji])).toEqual([
      ['Till festen', '🎉'],
      ['Nu', '❗'],
    ])
    expect(changed.labels?.[1]?.id).toBe(now.id)
    const { labels, items } = await ask(maja, 'get_list', { list_id })
    expect(labels).toEqual(changed.labels)
    expect(items.map(({ name, label_ids }) => [name, label_ids])).toEqual([
      ['Mjölk', [now.id]],
      ['Te', []],
      ['Bröd', []],
    ])
  })

  it('are not changed by someone who had not seen what another just did', async () => {
    const { ask, answerTo, elin, household_id, now, found } = await withLabels()
    const set = { household_id, labels: [found, now], before: [now, found] }

    expect(await answerTo(elin, 'set_labels', set)).toBe('yes')
    expect(await answerTo(elin, 'set_labels', { ...set, labels: [now] })).toBe('conflict')
    expect((await ask(elin, 'get_household', { household_id })).labels).toEqual([found, now])
  })

  it('have one emoji or none, and changing it counts as a change', async () => {
    const { answerTo, elin, household_id, now } = await withLabels()
    const set = (emoji: string | null, before = now) =>
      answerTo(elin, 'set_labels', { household_id, labels: [{ ...now, emoji }], before: [before] })

    for (const wrong of ['', 'nu', '1', '❗👀', '❗ ']) expect(await set(wrong)).toBe('bad_request')
    expect(await answerTo(elin, 'set_labels', { household_id, labels: [now] })).toBe('yes')
    expect(await set('👨‍👩‍👧')).toBe('yes')
    expect(await set('❗')).toBe('conflict')
    expect(await set(null, { ...now, emoji: '👨‍👩‍👧' })).toBe('yes')
  })

  it('takes none of another household, and none twice', async () => {
    const { deps, db, answerTo, elin, nils, household_id, now } = await withLabels()
    const other = makeHousehold(deps, { name: 'Stugan', runs: [nils] })
    db.insert(label).values({ id: 'theirs', household_id: other, name: 'Till båten', position: 0 }).run()
    const set = (ids: string[]) =>
      answerTo(elin, 'set_labels', { household_id, labels: ids.map((id) => ({ id, name: id, emoji: null })) })

    expect(await set(['theirs'])).toBe('bad_request')
    expect(await set([now.id, now.id])).toBe('bad_request')
    expect(db.select().from(label).where(eq(label.id, 'theirs')).get()?.name).toBe('Till båten')
  })
})

describe('the storage places', () => {
  const withPlaces = async () => {
    const house = openHouse()
    const { ask, elin, household_id } = house
    await ask(elin, 'add_place', { household_id, name: 'Kylskåpet', room: 'Köket' })
    await ask(elin, 'add_place', { household_id, name: 'Skafferiet', room: 'Köket' })
    const { places } = await ask(elin, 'add_place', { household_id, name: 'Frysen' })
    const [fridge, larder, freezer] = places
    if (fridge === undefined || larder === undefined || freezer === undefined) throw new Error('Too few')

    return { ...house, fridge, larder, freezer }
  }

  it('are changed and removed by those who run the household', async () => {
    const placeIn = async ({ ask, elin, household_id }: House) => {
      const { places } = await ask(elin, 'add_place', { household_id, name: 'Frysen' })

      return { place_id: places[0]?.id ?? '' }
    }

    expect(
      await whoMay('update_place', async (house) => ({ ...(await placeIn(house)), name: 'Kylen' })),
    ).toEqual(forThoseWhoRunIt)
    expect(await whoMay('remove_place', placeIn)).toEqual(forThoseWhoRunIt)
  })

  it('can be renamed and moved', async () => {
    const { ask, elin, freezer } = await withPlaces()
    const { places } = await ask(elin, 'update_place', {
      place_id: freezer.id,
      position: 0,
      room: 'Källaren',
    })

    expect(places.map(({ name, room, position }) => [name, room, position])).toEqual([
      ['Frysen', 'Källaren', 0],
      ['Kylskåpet', 'Köket', 1],
      ['Skafferiet', 'Köket', 2],
    ])
  })

  it('stay together with the others in the same room', async () => {
    const { ask, elin, household_id, freezer, fridge } = await withPlaces()
    const names = (places: { name: string }[]) => places.map(({ name }) => name)

    const added = await ask(elin, 'add_place', { household_id, name: 'Fruktskålen', room: 'Köket' })
    expect(names(added.places)).toEqual(['Kylskåpet', 'Skafferiet', 'Fruktskålen', 'Frysen'])
    const moved = await ask(elin, 'update_place', { place_id: fridge.id, position: 2 })
    expect(names(moved.places)).toEqual(['Skafferiet', 'Fruktskålen', 'Kylskåpet', 'Frysen'])
    const into = await ask(elin, 'update_place', { place_id: freezer.id, room: 'Köket' })
    expect(names(into.places)).toEqual(['Skafferiet', 'Fruktskålen', 'Kylskåpet', 'Frysen'])
    const out = await ask(elin, 'update_place', { place_id: fridge.id, room: 'Källaren' })
    expect(names(out.places)).toEqual(['Skafferiet', 'Fruktskålen', 'Frysen', 'Kylskåpet'])
  })

  it('leave what was there in the pantry, added to what had no place', async () => {
    const { db, ask, elin, household_id, fridge, larder, changesDuring } = await withPlaces()
    db.insert(thing)
      .values({ id: 'milk', household_id, seq: 0, name: 'Mjölk', name_key: 'mjölk', written: {} })
      .run()
    db.insert(thing)
      .values({
        id: 'ham',
        household_id,
        seq: 0,
        name: 'Skinka',
        name_key: 'skinka',
        usual_place_id: fridge.id,
        written: {},
      })
      .run()
    const { by } = db.$client.prepare('select "by" from change limit 1').get() ?? {}
    const put = (id: string, place_id: string, amount: number) =>
      db
        .insert(stock)
        .values({
          id,
          thing_id: 'milk',
          place_id,
          level: 'some',
          amount,
          unit: 'l',
          counted_by: String(by),
          counted_at: '2026-12-27T12:00:00.000Z',
        })
        .run()
    put('cold', fridge.id, 2)
    put('dry', larder.id, 1)

    const remove = async (place_id: string) => ask(elin, 'remove_place', { place_id })
    expect(await changesDuring(() => remove(fridge.id))).toEqual([
      { kind: 'thing', object_id: 'milk', account_id: null },
      { kind: 'thing', object_id: 'ham', account_id: null },
      { kind: 'household', object_id: household_id, account_id: null },
    ])
    expect((await remove(larder.id)).places).toMatchObject([{ name: 'Frysen', position: 0 }])
    const [milk, ham] = readThings(db, ['milk', 'ham'])
    expect(milk?.stock.map(({ place_id, amounts }) => ({ place_id, amounts }))).toEqual([
      { place_id: null, amounts: [{ amount: 3, unit: 'l' }] },
    ])
    expect(ham?.usual_place_id).toBeNull()
  })
})

describe('changing your name', () => {
  it('changes it on everything the person has done, and tells those who see it', async () => {
    const { deps, db, ask, maja, household_id, list_id, changesDuring } = openHouse()
    const app = makeApp(deps, maja, { rights: ['households:write'], households: 'every' })
    await ask(app, 'create_household', { name: 'Stugan' })
    await ask(maja, 'create_household', { name: 'Båten' })
    const alone = makeList(deps, { maker: maja })
    const rename = async () => {
      expect(await ask(maja, 'update_me', { name: 'Maja Lind', lang: 'en' })).toMatchObject({
        name: 'Maja Lind',
        lang: 'en',
      })
    }

    expect(await changesDuring(rename)).toEqual(
      expect.arrayContaining([
        { kind: 'household', object_id: household_id, account_id: null },
        { kind: 'list', object_id: alone, account_id: null },
        { kind: 'list', object_id: list_id, account_id: null },
      ]),
    )
    expect(db.$client.prepare('select name, count(*) as n from author group by name').all()).toEqual([
      { name: 'Maja Lind', n: 2 },
    ])
    expect(db.select().from(account).where(eq(account.id, maja.id)).get()?.name).toBe('Maja Lind')
    expect(db.select().from(member).where(eq(member.account_id, maja.id)).all()).toHaveLength(3)
  })

  it('is not for other apps', async () => {
    const { deps, answerTo, maja } = openHouse()
    const app = makeApp(deps, maja, { rights: ['households:write', 'lists:write'] })

    expect(await answerTo(app, 'update_me', { name: 'Majsan' })).toBe('not_allowed')
  })
})
