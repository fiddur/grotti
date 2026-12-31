import type { ThingDeed, Written } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { bought, itemPart, needBought, needSet, place, stock, thing } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeList } from '../testing/people.ts'
import { changeThing } from './writes.ts'

const everyoneOn = { runs: 'yes', member: 'yes', guest: 'yes', stranger: 'not_found' }

const itemIn = ({ changes }: Written) => {
  const found = changes[0]?.item
  if (!found) throw new Error('There is no item in the answer')

  return found
}

const add = async ({ ask, maja, list_id }: House, name = 'Mjölk', amount?: number, unit?: string) =>
  itemIn(await ask(maja, 'add_items', { list_id, items: [{ name, amount, unit }] }))

const withItem = async (house: House) => ({ list_id: house.list_id, item_id: (await add(house)).id })

const seenNow = async ({ ask, elin, list_id }: House, minutesAgo = 0) => {
  const { seen } = await ask(elin, 'get_list', { list_id })

  return () => ({
    change: {
      id: crypto.randomUUID(),
      made_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      seen,
    },
  })
}

const addThing = ({ db, household_id }: House, id: string, name: string) =>
  db.insert(thing).values({ id, household_id, seq: 1, name, name_key: name.toLowerCase(), written: {} }).run()

describe('who may change what is on a list', () => {
  it('is everyone on it', async () => {
    for (const answers of [
      await whoMay('add_items', ({ list_id }) => ({ list_id, items: [{ name: 'Mjölk' }] })),
      await whoMay('update_item', async (house) => ({ ...(await withItem(house)), name: 'Lättmjölk' })),
      await whoMay('set_item_amount', async (house) => ({
        ...(await withItem(house)),
        amount: 2,
        unit: 'l',
      })),
      await whoMay('tick_item', withItem),
      await whoMay('untick_item', withItem),
      await whoMay('remove_item', withItem),
      await whoMay('clear_ticked', ({ list_id }) => ({ list_id })),
      await whoMay('resolve_kept', async (house) => ({
        item_id: (await withItem(house)).item_id,
        keep: true,
      })),
      await whoMay('add_comment', async (house) => ({
        item_id: (await withItem(house)).item_id,
        text: 'Ekologisk',
      })),
    ]) {
      expect(answers).toEqual(everyoneOn)
    }
  })

  it('deletes only the comments that they wrote', async () => {
    const commentBy = (who: 'maja' | 'nils') => async (house: House) => {
      const { item_id } = await withItem(house)
      const written = await house.ask(house[who], 'add_comment', { item_id, text: 'Ekologisk' })

      return { comment_id: itemIn(written).comments[0]?.id ?? '' }
    }

    expect(await whoMay('delete_comment', commentBy('maja'))).toEqual({
      runs: 'not_allowed',
      member: 'yes',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
    expect(await whoMay('delete_comment', commentBy('nils'))).toMatchObject({
      member: 'not_allowed',
      guest: 'yes',
    })
  })

  it('does not let anyone reach an item through another list', async () => {
    const house = openHouse()
    const { item_id } = await withItem(house)
    const own = makeList(house.deps, { maker: house.sten })

    expect(await house.answerTo(house.sten, 'tick_item', { list_id: own, item_id })).toBe('not_found')
    expect(await house.answerTo(house.sten, 'resolve_kept', { item_id, keep: false })).toBe('not_found')
  })

  it('needs the right for what it is about', async () => {
    const house = openHouse()
    const { deps, elin, household_id, list_id, answerTo } = house
    const { item_id } = await withItem(house)
    addThing(house, 'flour', 'Mjöl')
    const forLists = makeApp(deps, elin, { rights: ['lists:write'], lists: [list_id] })
    const forPantry = makeApp(deps, elin, {
      rights: ['pantry:write'],
      lists: [list_id],
      households: [household_id],
    })
    const mayOnlyAdd = makeApp(deps, elin, { rights: ['lists:add'], lists: [list_id] })

    expect(await answerTo(forLists, 'add_comment', { item_id, text: 'Hej' })).toBe('yes')
    expect(await answerTo(forLists, 'add_comment', { thing_id: 'flour', text: 'Hej' })).toBe('not_allowed')
    expect(await answerTo(forPantry, 'add_comment', { thing_id: 'flour', text: 'Hej' })).toBe('yes')
    expect(await answerTo(forPantry, 'add_comment', { item_id, text: 'Hej' })).toBe('not_allowed')
    expect(await answerTo(mayOnlyAdd, 'tick_item', { list_id, item_id })).toBe('not_allowed')
  })

  it('deletes only their own comments in the pantry too', async () => {
    const house = openHouse()
    const { ask, answerTo, elin, maja } = house
    addThing(house, 'flour', 'Mjöl')
    const { changes } = await ask(maja, 'add_comment', { thing_id: 'flour', text: 'Special' })
    const comment_id = changes[0]?.thing?.comments[0]?.id ?? ''

    expect(await answerTo(elin, 'delete_comment', { comment_id })).toBe('not_allowed')
    expect(await answerTo(house.nils, 'delete_comment', { comment_id })).toBe('not_found')
    expect(await answerTo(maja, 'delete_comment', { comment_id })).toBe('yes')
  })

  it('tells a guest neither which household it is nor what is in its pantry', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, list_id, household_id } = house
    addThing(house, 'whisky', 'Whisky')
    const written = await ask(nils, 'add_items', { list_id, items: [{ name: 'Whisky' }] })
    expect(itemIn(written).thing_id).toBeNull()
    expect(JSON.stringify(written)).not.toContain(household_id)
    const listFor = async (who: typeof elin) => (await ask(who, 'get_list', { list_id })).items[0]?.thing_id
    expect(await listFor(nils)).toBeNull()
    expect(await listFor(maja)).toBe('whisky')
    const app = makeApp(house.deps, maja, { rights: ['lists:read'], lists: [list_id] })
    expect(await listFor(app)).toBeNull()
  })

  it('lets only the household comment on what is in its pantry', async () => {
    expect(
      await whoMay('add_comment', (house) => {
        addThing(house, 'flour', 'Mjöl')

        return { thing_id: 'flour', text: 'Finns i källaren' }
      }),
    ).toEqual({ runs: 'yes', member: 'yes', guest: 'not_found', stranger: 'not_found' })
  })

  it('asks for exactly one thing to comment on', async () => {
    const { answerTo, elin } = openHouse()

    expect(await answerTo(elin, 'add_comment', { text: 'Hej' })).toBe('bad_request')
    expect(await answerTo(elin, 'add_comment', { text: 'Hej', item_id: 'a', thing_id: 'b' })).toBe(
      'bad_request',
    )
  })
})

describe('adding', () => {
  it('shows what was added together in the order it was given', async () => {
    const { ask, elin, list_id } = openHouse()
    const names = ['Te', 'Bröd', 'Ost', 'Äpplen', 'Kaffe', 'Mjölk', 'Dill', 'Smör']
    await ask(elin, 'add_items', { list_id, items: names.map((name) => ({ name })) })

    expect((await ask(elin, 'get_list', { list_id })).items.map(({ name }) => name)).toEqual(names)
  })

  it('adds up the same thing and keeps each reason', async () => {
    const house = openHouse()
    const { ask, nils, list_id } = house
    const first = await add(house, 'Grädde', 2, 'dl')
    const second = itemIn(
      await ask(nils, 'add_items', {
        list_id,
        items: [{ name: 'grädde', amount: 3, unit: 'dl', recipe_name: 'Paj' }],
      }),
    )

    expect(second).toMatchObject({ id: first.id, total: [{ amount: 5, unit: 'dl' }] })
    expect(second.parts.map(({ kind, label }) => [kind, label])).toEqual([
      ['added', null],
      ['recipe', 'Paj'],
    ])
  })

  it('knows the thing in the pantry and its section by any of its names', async () => {
    const house = openHouse()
    const { ask, db, elin, list_id, household_id } = house
    const { sections } = await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Mejeri' }] })
    addThing(house, 'milk', 'Mjölk')
    db.update(thing).set({ section_id: sections[0]?.id }).where(eq(thing.id, 'milk')).run()

    expect(await add(house, 'mjölk')).toMatchObject({ thing_id: 'milk', section_id: sections[0]?.id })
    expect(
      await house.answerTo(elin, 'add_items', { list_id, items: [{ name: 'Ost', thing_id: 'cheese' }] }),
    ).toBe('not_found')
  })

  it('puts it in the section where it was the last time', async () => {
    const house = openHouse()
    const { ask, deps, maja, elin, list_id, household_id } = house
    const { sections } = await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Bröd' }] })
    const section_id = sections[0]?.id ?? ''
    await ask(maja, 'update_item', { list_id, item_id: (await add(house, 'Limpa')).id, section_id })
    const other = makeList(deps, { maker: elin, household_id })

    const again = await ask(maja, 'add_items', { list_id: other, items: [{ name: 'limpa' }] })
    expect(itemIn(again).section_id).toBe(section_id)
  })

  it('uses no thing from a household that the list does not belong to', async () => {
    const house = openHouse()
    const { deps, elin, ask } = house
    addThing(house, 'milk', 'Mjölk')
    const alone = makeList(deps, { maker: elin })

    const added = await ask(elin, 'add_items', { list_id: alone, items: [{ name: 'Mjölk' }] })
    expect(itemIn(added).thing_id).toBeNull()
  })

  it('shows the address of a private recipe only to the one who added it', async () => {
    const { ask, maja, nils, list_id } = openHouse()
    const recipe = { recipe_name: 'Paj', recipe_url: 'https://byggvir.example.org/r/1', recipe_private: true }
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjöl', ...recipe }] })
    const urlFor = async (who: typeof maja) =>
      (await ask(who, 'get_list', { list_id })).items[0]?.parts[0]?.url

    expect(await urlFor(maja)).toBe(recipe.recipe_url)
    expect(await urlFor(nils)).toBeNull()
  })
})

describe('adding from an app that cannot read the list', () => {
  const open = () => {
    const house = openHouse()
    const { deps, elin, list_id, ask, maja } = house
    const app = makeApp(deps, elin, { rights: ['lists:add'], lists: [list_id] })
    const stamp = () => ({ id: crypto.randomUUID(), made_at: new Date().toISOString() })
    const send = (change = stamp(), amount = 3) =>
      ask(app, 'add_items', { list_id, items: [{ name: 'Kaffe', amount, unit: 'pkt' }], change })
    const coffee = async () => (await ask(maja, 'get_list', { list_id })).items

    return { ...house, app, stamp, send, coffee }
  }

  it('is done once when it is sent again', async () => {
    const { stamp, send, coffee } = open()
    const change = stamp()

    expect(await send(change)).toEqual(await send(change))
    expect(await coffee()).toMatchObject([{ total: [{ amount: 3, unit: 'pkt' }] }])
  })

  it('takes away the tick that somebody else has put there', async () => {
    const { ask, maja, list_id, send, coffee } = open()
    await send()
    const [there] = await coffee()
    await ask(maja, 'tick_item', { list_id, item_id: there?.id ?? '' })
    await send()

    expect(await coffee()).toMatchObject([{ ticks: [], kept: null, total: [{ amount: 6, unit: 'pkt' }] }])
  })

  it('starts anew after somebody else has bought it or taken it off', async () => {
    for (const buys of [true, false]) {
      const { ask, maja, list_id, send, coffee } = open()
      await send()
      const [there] = await coffee()
      const which = { list_id, item_id: there?.id ?? '' }
      if (buys) await ask(maja, 'tick_item', which)
      await (buys ? ask(maja, 'clear_ticked', { list_id }) : ask(maja, 'remove_item', which))
      expect(await coffee()).toEqual([])
      await send(undefined, 1)

      expect(await coffee()).toMatchObject([
        { ticks: [], kept: null, removed: null, total: [{ amount: 1, unit: 'pkt' }] },
      ])
    }
  })

  it('answers that a deleted list is gone', async () => {
    const { answerTo, ask, app, elin, list_id, stamp } = open()
    await ask(elin, 'delete_list', { list_id })

    expect(await answerTo(app, 'add_items', { list_id, items: [{ name: 'Kaffe' }], change: stamp() })).toBe(
      'deleted',
    )
  })
})

describe('a change that does not say what was seen', () => {
  const aWhileAgo = () => ({
    id: crypto.randomUUID(),
    made_at: new Date(Date.now() - 3 * 60_000).toISOString(),
  })

  it('counts as made after everything before it, also when its clock is slow', async () => {
    const { ask, elin, maja, list_id, ...house } = openHouse()
    const which = await withItem({ ask, elin, maja, list_id, ...house })
    await ask(maja, 'set_item_amount', { ...which, amount: 4, unit: 'l' })
    await ask(maja, 'update_item', { ...which, name: 'Lättmjölk' })
    await ask(elin, 'set_item_amount', { ...which, amount: 9, unit: 'l', change: aWhileAgo() })
    await ask(elin, 'update_item', { ...which, name: 'Havremjölk', change: aWhileAgo() })

    expect((await ask(maja, 'get_list', { list_id })).items).toMatchObject([
      { name: 'Havremjölk', total: [{ amount: 9, unit: 'l' }] },
    ])
  })

  it('does not become the one who added what was there', async () => {
    const house = openHouse()
    const { ask, elin, maja, list_id } = house
    const { added_by } = await add(house)
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }], change: aWhileAgo() })

    expect((await ask(maja, 'get_list', { list_id })).items).toMatchObject([{ added_by }])
  })
})

describe('changing an item', () => {
  it('changes what is said, and an empty section takes it away', async () => {
    const house = openHouse()
    const { ask, answerTo, elin, maja, household_id } = house
    const { sections } = await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Bröd' }] })
    const which = await withItem(house)

    const changed = await ask(maja, 'update_item', { ...which, section_id: sections[0]?.id, name: 'Limpa' })
    expect(itemIn(changed)).toMatchObject({ name: 'Limpa', section_id: sections[0]?.id })
    expect(itemIn(await ask(maja, 'update_item', { ...which, section_id: '' }))).toMatchObject({
      name: 'Limpa',
      section_id: null,
    })
    expect(await answerTo(maja, 'update_item', which)).toBe('bad_request')
    expect(await answerTo(maja, 'update_item', { ...which, section_id: 'elsewhere' })).toBe('not_found')
  })

  it('makes a new section last in the store, and tells everyone about it', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, list_id, household_id } = house
    await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Bröd' }, { name: 'Fryst' }] })
    const which = await withItem(house)
    const { seen } = await ask(nils, 'get_changes', { after: Number.MAX_SAFE_INTEGER })

    const { changes } = await ask(elin, 'update_item', { ...which, section_name: 'Te & kaffe' })
    const { sections } = await ask(maja, 'get_household', { household_id })
    expect(sections.map(({ name }) => name)).toEqual(['Bröd', 'Fryst', 'Te & kaffe'])
    expect(changes).toMatchObject([
      { kind: 'item', item: { section_id: sections[2]?.id } },
      { kind: 'household', id: household_id, household: { sections } },
    ])
    expect((await ask(nils, 'get_list', { list_id })).sections).toEqual(sections)
    expect((await ask(nils, 'get_changes', { after: seen })).changes).toMatchObject([
      { kind: 'list_added', id: list_id },
      { kind: 'item' },
    ])
  })

  it('takes the section that is there when it has the same name', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, household_id } = house
    const { sections } = await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Bröd' }] })
    const which = await withItem(house)

    for (const who of [elin, maja, nils]) {
      await ask(who, 'update_item', { ...which, section_id: '' })
      const { changes } = await ask(who, 'update_item', { ...which, section_name: ' bröd' })
      expect(changes).toMatchObject([{ item: { section_id: sections[0]?.id } }])
    }
    expect((await ask(elin, 'get_household', { household_id })).sections).toEqual(sections)
  })

  it('knows a usual section by its name in any language', async () => {
    const house = openHouse()
    const { ask, elin, household_id } = house
    const { sections } = await ask(elin, 'set_store_order', {
      household_id,
      sections: [{ name: 'Dairy and eggs' }],
    })

    const { changes } = await ask(elin, 'update_item', {
      ...(await withItem(house)),
      section_name: 'Mejeri och ägg',
    })
    expect(changes).toMatchObject([{ item: { section_id: sections[0]?.id } }])
  })

  it('lets only those who run the household make a section', async () => {
    const naming = async (house: House) => ({ ...(await withItem(house)), section_name: 'Te & kaffe' })

    expect(await whoMay('update_item', naming)).toEqual({
      runs: 'yes',
      member: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
  })

  it('makes no section when the item is not there, or on a list without a household', async () => {
    const house = openHouse()
    const { ask, answerTo, deps, elin, list_id, household_id } = house
    const { sections } = await ask(elin, 'get_household', { household_id })
    const which = await withItem(house)
    const wanted = { section_name: 'Te & kaffe' }

    expect(await answerTo(elin, 'update_item', { list_id, item_id: 'none', ...wanted })).toBe('not_found')
    expect(await answerTo(elin, 'update_item', { ...which, section_id: '', ...wanted })).toBe('bad_request')
    expect((await ask(elin, 'get_household', { household_id })).sections).toEqual(sections)

    const alone = makeList(deps, { maker: elin })
    const { id } = itemIn(await ask(elin, 'add_items', { list_id: alone, items: [{ name: 'Te' }] }))
    const there = { list_id: alone, item_id: id, ...wanted }
    expect(await answerTo(elin, 'update_item', there)).toBe('not_found')
    const late = await seenNow(house)
    expect(itemIn(await ask(elin, 'update_item', { ...there, ...late() })).section_id).toBeNull()
  })

  it('marks it with labels and takes them off, without touching those that are not named', async () => {
    const house = openHouse()
    const { ask, answerTo, elin, maja, nils, household_id } = house
    const { labels = [] } = await ask(elin, 'set_labels', {
      household_id,
      labels: [
        { name: 'Behövs nu', emoji: null },
        { name: 'Om det finns', emoji: null },
      ],
    })
    const [now = '', found = ''] = labels.map(({ id }) => id)
    const which = await withItem(house)
    const markedAfter = async (
      who: typeof elin,
      wanted: { add_labels?: string[]; remove_labels?: string[] },
    ) => itemIn(await ask(who, 'update_item', { ...which, ...wanted })).label_ids

    expect(await markedAfter(maja, { add_labels: [now] })).toEqual([now])
    expect(await markedAfter(nils, { add_labels: [found, now] })).toEqual([now, found].toSorted())
    expect(await markedAfter(elin, { remove_labels: [now] })).toEqual([found])
    expect(await answerTo(elin, 'update_item', { ...which, add_labels: [now], remove_labels: [now] })).toBe(
      'bad_request',
    )
    expect(await answerTo(elin, 'update_item', { ...which, add_labels: [] })).toBe('bad_request')
  })

  it('knows only the labels of the household, and leaves out one that is gone in a late change', async () => {
    const house = openHouse()
    const { ask, answerTo, elin, household_id } = house
    const { labels = [] } = await ask(elin, 'set_labels', {
      household_id,
      labels: [{ name: 'Behövs nu', emoji: null }],
    })
    const [now = ''] = labels.map(({ id }) => id)
    const which = await withItem(house)
    const late = await seenNow(house)

    expect(await answerTo(elin, 'update_item', { ...which, add_labels: ['theirs'] })).toBe('not_found')
    const marked = await ask(elin, 'update_item', { ...which, add_labels: ['gone', now], ...late() })
    expect(itemIn(marked).label_ids).toEqual([now])
  })

  it('goes with another thing in the pantry when it gets another name', async () => {
    const house = openHouse()
    const { ask, maja } = house
    addThing(house, 'milk', 'Mjölk')
    addThing(house, 'oat', 'Havremjölk')
    const which = await withItem(house)
    const renamed = async (name: string) =>
      itemIn(await ask(maja, 'update_item', { ...which, name })).thing_id

    expect(await renamed('Havremjölk')).toBe('oat')
    expect(await renamed('Något annat')).toBeNull()
    expect(await renamed('mjölk')).toBe('milk')
  })

  it('writes the whole amount, or none', async () => {
    const house = openHouse()
    const { ask, maja, list_id } = house
    const { id: item_id } = await add(house, 'Mjölk', 2, 'l')
    const setTo = async (amount: number | null) =>
      itemIn(await ask(maja, 'set_item_amount', { list_id, item_id, amount, unit: 'l' })).total

    expect(await setTo(3)).toEqual([{ amount: 3, unit: 'l' }])
    expect(await setTo(null)).toEqual([])
  })
})

describe('taking things off', () => {
  it('keeps what somebody else has changed, and tells both of them', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    const { id: item_id } = await add(house)
    const stamp = await seenNow(house)
    await ask(nils, 'add_comment', { item_id, text: 'Den med låg fetthalt' })
    const removed = await ask(elin, 'remove_item', { list_id, item_id, ...stamp() })

    expect(itemIn(removed)).toMatchObject({
      removed: null,
      kept: { because: [{ did: 'commented' }] },
    })
    const noticesFor = async (who: typeof elin) =>
      (await ask(who, 'list_notices', {})).notices.map(({ kind, name }) => [kind, name])
    expect(await noticesFor(elin)).toEqual([['item_kept', 'Mjölk']])
    expect(await noticesFor(nils)).toEqual([['item_kept', 'Mjölk']])
  })

  it('takes the notice away for everyone when someone has chosen', async () => {
    for (const keep of [true, false]) {
      const house = openHouse()
      const { ask, elin, maja, nils, list_id } = house
      const { id: item_id } = await add(house)
      const stamp = await seenNow(house)
      await ask(nils, 'tick_item', { list_id, item_id })
      await ask(elin, 'remove_item', { list_id, item_id, ...stamp() })

      const chosen = itemIn(await ask(maja, 'resolve_kept', { item_id, keep }))
      expect(chosen.kept).toBeNull()
      expect(chosen.removed === null).toBe(keep)
      expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
      expect((await ask(nils, 'list_notices', {})).notices).toEqual([])
    }
  })

  it('tells someone who turns out to be a part of it later', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, list_id } = house
    const { id: item_id } = await add(house)
    const stamp = await seenNow(house)
    await ask(nils, 'tick_item', { list_id, item_id })
    await ask(elin, 'remove_item', { list_id, item_id, ...stamp() })
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
    await ask(maja, 'add_comment', { item_id, text: 'Två, tack', ...stamp() })

    for (const who of [elin, maja, nils]) expect((await ask(who, 'list_notices', {})).notices).toHaveLength(1)
  })

  it('leaves an item alone when the choice was already known, with a stamp too', async () => {
    const house = openHouse()
    const { ask, elin, list_id } = house
    const { id: item_id } = await add(house)
    const stamp = await seenNow(house)

    expect(itemIn(await ask(elin, 'resolve_kept', { item_id, keep: false, ...stamp() })).removed).toBeNull()
    expect((await ask(elin, 'get_list', { list_id })).items).toHaveLength(1)
  })

  it('leaves an item that somebody else has chosen to keep, for someone with an old screen', async () => {
    const house = openHouse()
    const { ask, elin, maja, nils, list_id } = house
    const { id: item_id } = await add(house)
    const stamp = await seenNow(house)
    await ask(nils, 'tick_item', { list_id, item_id })
    await ask(elin, 'remove_item', { list_id, item_id, ...stamp() })
    const late = await seenNow(house)
    await ask(maja, 'resolve_kept', { item_id, keep: true })

    expect(itemIn(await ask(elin, 'resolve_kept', { item_id, keep: false }))).toMatchObject({
      removed: null,
      kept: null,
    })
    expect(itemIn(await ask(elin, 'resolve_kept', { item_id, keep: false, ...late() }))).toMatchObject({
      removed: null,
      kept: { because: [{ did: 'kept' }] },
    })
  })

  it('tells nobody who no longer sees the list', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    const { id: item_id } = await add(house)
    const stamp = await seenNow(house)
    await ask(nils, 'tick_item', { list_id, item_id })
    await ask(elin, 'remove_guest', { list_id, account_id: nils.id })
    await ask(elin, 'remove_item', { list_id, item_id, ...stamp() })

    expect((await ask(nils, 'list_notices', {})).notices).toEqual([])
    expect((await ask(elin, 'list_notices', {})).notices).toHaveLength(1)
  })

  it('clears what is ticked and remembers that it was bought', async () => {
    const house = openHouse()
    const { ask, db, elin, maja, list_id, household_id } = house
    const milk = await add(house)
    await add(house, 'Bröd')
    await ask(maja, 'tick_item', { list_id, item_id: milk.id })
    await ask(elin, 'clear_ticked', { list_id })

    expect((await ask(elin, 'get_list', { list_id })).items.map(({ name }) => name)).toEqual(['Bröd'])
    expect(db.select().from(bought).all()).toEqual([
      expect.objectContaining({ name: 'Mjölk', household_id, account_id: null, list_id }),
    ])
  })

  it('clears late only what the person knew was ticked', async () => {
    const house = openHouse()
    const { ask, elin, maja, list_id } = house
    const [milk, bread] = [await add(house), await add(house, 'Bröd')]
    await ask(maja, 'tick_item', { list_id, item_id: milk.id })
    const stamp = await seenNow(house)
    await ask(maja, 'tick_item', { list_id, item_id: bread.id })
    await ask(elin, 'clear_ticked', { list_id, ...stamp() })

    expect((await ask(elin, 'get_list', { list_id })).items).toEqual([
      expect.objectContaining({ name: 'Bröd', kept: null }),
    ])
  })

  it('marks what somebody else unticked before a late clearing came', async () => {
    const house = openHouse()
    const { ask, elin, maja, db, list_id } = house
    const { id: item_id } = await add(house)
    await ask(maja, 'tick_item', { list_id, item_id })
    const stamp = await seenNow(house)
    await ask(maja, 'untick_item', { list_id, item_id })
    const cleared = await ask(elin, 'clear_ticked', { list_id, item_ids: [item_id], ...stamp() })

    expect(itemIn(cleared)).toMatchObject({ removed: null, kept: { because: [{ did: 'unticked' }] } })
    expect(db.select().from(bought).all()).toEqual([])
  })

  it('clears what the same person ticked just before, also when their clock is slow', async () => {
    const house = openHouse()
    const { ask, elin, list_id } = house
    const { id: item_id } = await add(house)
    const stamp = await seenNow(house, 5)
    await ask(elin, 'tick_item', { list_id, item_id, ...stamp() })
    await ask(elin, 'clear_ticked', { list_id, ...stamp() })

    expect((await ask(elin, 'get_list', { list_id })).items).toEqual([])
  })

  it('forgets that it was bought when it comes back to the list', async () => {
    const house = openHouse()
    const { ask, db, elin, list_id } = house
    const { id: item_id } = await add(house)
    const buy = async () => {
      await ask(elin, 'tick_item', { list_id, item_id })
      await ask(elin, 'clear_ticked', { list_id })
    }
    await buy()
    await ask(elin, 'resolve_kept', { item_id, keep: true })
    expect(db.select().from(bought).all()).toEqual([])
    await buy()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    expect(db.select().from(bought).all()).toHaveLength(1)
  })

  it('clears nothing for someone whose number is from before the server was restored', async () => {
    const house = openHouse()
    const { ask, elin, nils, list_id } = house
    const { id: item_id } = await add(house)
    await ask(nils, 'tick_item', { list_id, item_id })
    const change = () => ({ id: crypto.randomUUID(), made_at: new Date().toISOString(), seen: 1000 })
    await ask(elin, 'clear_ticked', { list_id, change: change() })
    expect((await ask(elin, 'get_list', { list_id })).items).toHaveLength(1)

    await ask(elin, 'remove_item', { list_id, item_id })
    await ask(elin, 'resolve_kept', { item_id, keep: true, change: change() })
    expect((await ask(elin, 'get_list', { list_id })).items).toHaveLength(1)
  })

  it('counts as bought only what was ticked', async () => {
    const house = openHouse()
    await house.ask(house.maja, 'remove_item', await withItem(house))

    expect(house.db.select().from(bought).all()).toEqual([])
  })

  it('clears only the items that are named, and skips those it does not know', async () => {
    const house = openHouse()
    const { ask, elin, maja, list_id } = house
    const [milk, bread, cheese] = [await add(house), await add(house, 'Bröd'), await add(house, 'Ost')]
    for (const { id: item_id } of [milk, bread]) await ask(maja, 'tick_item', { list_id, item_id })
    const { changes } = await ask(elin, 'clear_ticked', { list_id, item_ids: [milk.id, cheese.id, 'gone'] })

    expect(changes.map(({ item }) => item?.name)).toEqual(['Mjölk'])
    expect((await ask(elin, 'get_list', { list_id })).items.map(({ name }) => name)).toEqual(['Bröd', 'Ost'])
  })

  it('remembers only for the person what was bought on a list of their own', async () => {
    const { ask, db, deps, nils } = openHouse()
    const list_id = makeList(deps, { maker: nils })
    const item_id = itemIn(await ask(nils, 'add_items', { list_id, items: [{ name: 'Te' }] })).id
    await ask(nils, 'tick_item', { list_id, item_id })
    await ask(nils, 'clear_ticked', { list_id })

    expect(db.select().from(bought).all()).toEqual([
      expect.objectContaining({ household_id: null, account_id: nils.id }),
    ])
  })
})

describe('what another app needs', () => {
  const withNeed = async (house: House, amount: number | null) => {
    const { db, list_id } = house
    const { id: item_id } = await add(house, 'Kikärter')
    db.insert(needSet)
      .values({ id: 'set', list_id, app_key: 'k', app_name: 'Byggvir', replaced_at: '2026-12-27T12:00:00Z' })
      .run()
    const [part] = db.select().from(itemPart).where(eq(itemPart.item_id, item_id)).all()
    if (part === undefined) throw new Error('No part')
    db.update(itemPart)
      .set({
        kind: 'need',
        amount,
        unit: amount === null ? null : 'g',
        need_set_id: 'set',
        need_key: 'hummus',
      })
      .where(eq(itemPart.id, part.id))
      .run()

    return item_id
  }

  it('counts as bought when it is cleared or removed', async () => {
    for (const how of ['clear_ticked', 'remove_item'] as const) {
      const house = openHouse()
      const { ask, db, maja, list_id } = house
      const item_id = await withNeed(house, 400)
      if (how === 'clear_ticked') {
        await ask(maja, 'tick_item', { list_id, item_id })
        await ask(maja, how, { list_id })
      } else await ask(maja, how, { list_id, item_id })

      expect(db.select().from(needBought).all()).toEqual([
        expect.objectContaining({ need_set_id: 'set', need_key: 'hummus', amount: 400, unit: 'g' }),
      ])
    }
  })

  it('is settled without an amount too', async () => {
    const house = openHouse()
    const item_id = await withNeed(house, null)
    await house.ask(house.maja, 'remove_item', { list_id: house.list_id, item_id })

    expect(house.db.select().from(needBought).all()).toEqual([expect.objectContaining({ amount: null })])
  })

  it('is needed again when what was removed comes back', async () => {
    const house = openHouse()
    const { ask, db, elin, nils, list_id } = house
    const item_id = await withNeed(house, 400)
    const undone = async () => itemIn(await ask(elin, 'resolve_kept', { item_id, keep: true }))
    const stamp = await seenNow(house)
    const removed = itemIn(await ask(elin, 'remove_item', { list_id, item_id }))
    expect(removed.bought).toEqual([expect.objectContaining({ amount: 400, unit: 'g' })])
    expect(await undone()).toMatchObject({
      to_buy: [{ amount: 400, unit: 'g' }],
      enough: false,
      removed: null,
    })

    await ask(elin, 'tick_item', { list_id, item_id })
    await ask(elin, 'clear_ticked', { list_id })
    expect(db.select().from(needBought).all()).toHaveLength(1)
    const late = await ask(nils, 'add_comment', { item_id, text: 'Torkade', ...stamp() })
    expect(itemIn(late)).toMatchObject({ kept: { removal: { did: 'cleared' } }, bought: [] })
    expect(await undone()).toMatchObject({ to_buy: [{ amount: 400, unit: 'g' }], ticks: [] })
  })

  it('is not bought as long as the item is kept', async () => {
    const house = openHouse()
    const { ask, db, elin, nils, list_id } = house
    const item_id = await withNeed(house, 400)
    const stamp = await seenNow(house)
    await ask(nils, 'add_comment', { item_id, text: 'Torkade' })
    await ask(elin, 'remove_item', { list_id, item_id, ...stamp() })
    expect(db.select().from(needBought).all()).toEqual([])

    await ask(elin, 'resolve_kept', { item_id, keep: false })
    expect(db.select().from(needBought).all()).toHaveLength(1)
  })
})

it('keeps a pantry thing that somebody else changed, and tells whoever did until someone chooses', async () => {
  const house = openHouse()
  const { ask, deps, elin, maja } = house
  addThing(house, 'flour', 'Mjöl')
  await ask(maja, 'add_comment', { thing_id: 'flour', text: 'Special' })
  const now = deps.now()
  const made = { at: now.toISOString(), seen: 0 }
  changeThing(house.db, { deps, now, viewer: elin.viewer(), made, acting_for: null }, 'flour', {
    did: 'removed',
  })

  expect((await ask(maja, 'list_notices', {})).notices).toEqual([
    expect.objectContaining({ kind: 'thing_kept', name: 'Mjöl' }),
  ])
  const { changes } = await ask(elin, 'resolve_kept', { thing_id: 'flour', keep: false })
  expect(changes[0]?.thing).toMatchObject({ kept: null, removed: { did: 'removed' } })
  expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
})

it('knows a late choice about a pantry thing by what the other one chose', async () => {
  const house = openHouse()
  const { ask, deps, db, elin, maja, household_id } = house
  addThing(house, 'flour', 'Mjöl')
  await ask(maja, 'add_comment', { thing_id: 'flour', text: 'Special' })
  const now = deps.now()
  const made = { at: now.toISOString(), seen: 0 }
  const { seq } = changeThing(db, { deps, now, viewer: elin.viewer(), made, acting_for: null }, 'flour', {
    did: 'removed',
  })
  const change = () => ({ id: crypto.randomUUID(), made_at: new Date().toISOString(), seen: seq })
  await ask(maja, 'resolve_kept', { thing_id: 'flour', keep: true, change: change() })

  const unmarked = await ask(elin, 'resolve_kept', { thing_id: 'flour', keep: false })
  expect(unmarked.changes[0]).toMatchObject({ household_id, thing: { kept: null, removed: null } })
  const late = await ask(elin, 'resolve_kept', { thing_id: 'flour', keep: false, change: change() })
  expect(late.changes[0]?.thing).toMatchObject({ removed: null, kept: { because: [{ did: 'kept' }] } })
})

describe('a late choice about a pantry thing', () => {
  const pantry = () => {
    const clock = { at: Date.parse('2026-12-27T12:00:00Z') }
    const house = openHouse({ now: () => new Date((clock.at += 1000)) })
    const { ask, deps, db, elin, maja, household_id } = house
    addThing(house, 'flour', 'Mjöl')
    for (const id of ['a', 'b']) {
      db.insert(place).values({ id, household_id, name: id, position: 0 }).run()
      db.insert(stock)
        .values({ id: `in-${id}`, thing_id: 'flour', place_id: id, level: 'some', amount: 1, unit: 'kg' })
        .run()
    }
    const doAs = (who: typeof elin, deed: ThingDeed, seen: number | 'everything' = 'everything'): number => {
      const now = deps.now()
      const made = { at: now.toISOString(), seen }

      return changeThing(db, { deps, now, viewer: who.viewer(), made, acting_for: null }, 'flour', deed).seq
    }
    const choose = async (who: typeof elin, keep: boolean, seen?: number) => {
      const change = { id: crypto.randomUUID(), made_at: '2026-12-27T12:00:00Z', seen: seen ?? 0 }
      const { changes } = await ask(who, 'resolve_kept', {
        thing_id: 'flour',
        keep,
        ...(seen === undefined ? {} : { change }),
      })

      return changes[0]?.thing
    }

    return { ...house, elin, maja, doAs, choose }
  }

  it('is still about the removal when the other one did more afterwards', async () => {
    const { ask, elin, maja, doAs, choose } = pantry()
    const seen = doAs(elin, { did: 'removed' })
    await choose(maja, true)
    await ask(maja, 'add_comment', { thing_id: 'flour', text: 'Behövs' })

    expect(await choose(elin, false, seen)).toMatchObject({
      kept: { removal: { did: 'removed', by: { account_id: elin.id } } },
    })
  })

  it('is about the place that was used up then, not one that was used up later', async () => {
    const { elin, maja, doAs, choose } = pantry()
    const seen = doAs(elin, { did: 'used_up', place_id: 'b' })
    doAs(elin, { did: 'used_up', place_id: 'b' })
    doAs(elin, { did: 'used_up', place_id: 'a' })

    const kept = await choose(maja, true, seen)
    expect(kept?.kept).toMatchObject({
      removal: { did: 'used_up', place_id: 'b' },
      because: [{ did: 'kept_there', place_id: 'b' }],
    })
  })

  it('is about the whole thing while that is what is marked, also when a place was used up afterwards', async () => {
    const start = async () => {
      const { ask, elin, maja, doAs, choose } = pantry()
      await ask(maja, 'add_comment', { thing_id: 'flour', text: 'Behövs' })
      doAs(elin, { did: 'removed' }, 0)
      const seen = doAs(maja, { did: 'used_up', place_id: 'a' })

      return { elin, maja, seen, choose }
    }

    const one = await start()
    const kept = await one.choose(one.maja, true, one.seen)
    expect(kept).toMatchObject({ kept: null, removed: null })
    expect(kept?.stock.map(({ place_id, level }) => [place_id, level])).toEqual([
      ['a', 'out'],
      ['b', 'some'],
    ])

    const other = await start()
    expect(await other.choose(other.maja, false, other.seen)).toMatchObject({
      kept: null,
      removed: { did: 'removed' },
    })

    const kept_before = await start()
    await kept_before.choose(kept_before.elin, true)
    expect(await kept_before.choose(kept_before.maja, false, kept_before.seen)).toMatchObject({
      kept: { removal: { did: 'removed', by: { account_id: kept_before.maja.id } } },
    })

    const removed_before = await start()
    await removed_before.choose(removed_before.elin, false)
    const back = await removed_before.choose(removed_before.maja, true, removed_before.seen)
    expect(back?.stock.map(({ place_id, level }) => [place_id, level])).toEqual([
      ['a', 'out'],
      ['b', 'some'],
    ])
  })

  it('changes nothing when it says what is so already', async () => {
    const { elin, maja, doAs, choose } = pantry()
    const seq = doAs(elin, { did: 'removed' })

    expect(await choose(maja, false)).toMatchObject({ removed: { by: { account_id: elin.id } }, seq })
    expect(await choose(maja, false, seq)).toMatchObject({ removed: { by: { account_id: elin.id } }, seq })
  })
})
