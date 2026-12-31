import type { Item, NewThing, OutputOf, Right } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { only, openHome } from '../testing/home.ts'
import { whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList } from '../testing/people.ts'

const itemIn = ({ changes }: Pick<OutputOf<'merge_items'>, 'changes'>): Item => {
  const found = changes.flatMap(({ item }) => item ?? [])

  return only(found)
}

describe('merging two items on a list', () => {
  it('adds the amounts up and keeps the name of the first', async () => {
    const { add, merge, shown } = openHome()
    await add(
      { name: 'Mjölk', amount: 2, unit: 'l' },
      { name: 'Milk', amount: 5, unit: 'dl' },
      { name: 'Bröd' },
    )

    const item = itemIn(await merge(['Mjölk', 'Milk']))

    expect(item.name).toBe('Mjölk')
    expect(await shown()).toEqual(['Bröd', 'Mjölk 2.5 l'])
  })

  it('keeps amounts that do not add up side by side, and recipes, comments and who added what', async () => {
    const { ask, add, merge, maja, list_id, itemCalled, shown } = openHome()
    await add({ name: 'Ägg', amount: 6 }, { name: 'Egg', amount: 1, unit: 'paket', recipe_name: 'Pancakes' })
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Egg', amount: 2 }] })
    await ask(maja, 'add_comment', { item_id: (await itemCalled('Egg')).id, text: 'Ekologiska' })

    const item = itemIn(await merge(['Ägg', 'Egg']))

    expect(await shown()).toEqual(['Ägg 8 st + 1 pkt'])
    expect(item.parts.map(({ by, label }) => `${by.name} ${label}`).toSorted()).toEqual([
      'Elin Ek Pancakes',
      'Elin Ek null',
      'Maja Ek null',
    ])
    expect(item.comments.map(({ text }) => text)).toEqual(['Ekologiska'])
  })

  it('adds to an amount that somebody wrote by hand', async () => {
    const { ask, add, merge, elin, list_id, itemCalled, shown } = openHome()
    await add(
      { name: 'Mjölk', amount: 1, unit: 'l' },
      { name: 'Milk', amount: 3, unit: 'dl', recipe_name: 'Pancakes' },
      { name: 'Milk', amount: 1, unit: 'paket' },
    )
    const { id: item_id } = await itemCalled('Mjölk')
    await ask(elin, 'set_item_amount', { list_id, item_id, amount: 2, unit: 'l' })

    const item = itemIn(await merge(['Mjölk', 'Milk']))

    expect(await shown()).toEqual(['Mjölk 2.3 l + 1 pkt'])
    expect(item.parts.map(({ kind, label }) => `${kind} ${label}`).toSorted()).toEqual([
      'added null',
      'recipe Pancakes',
      'total null',
    ])
  })

  it('has the labels of both, and what somebody did to them before they knew counts', async () => {
    const { ask, add, merge, elin, maja, household_id, list_id, itemCalled } = openHome()
    const { labels = [] } = await ask(elin, 'set_labels', {
      household_id,
      labels: [
        { name: 'Behövs nu', emoji: null },
        { name: 'Om det finns', emoji: null },
        { name: 'Till festen', emoji: null },
      ],
    })
    const [now = '', found = '', party = ''] = labels.map(({ id }) => id)
    await add({ name: 'Mjölk' }, { name: 'Milk' })
    const [mjolk, milk] = [await itemCalled('Mjölk'), await itemCalled('Milk')]
    const mark = (item_id: string, add_labels: string[]) =>
      ask(elin, 'update_item', { list_id, item_id, add_labels })
    await mark(mjolk.id, [now])
    await mark(milk.id, [now, found])
    const { seen } = await ask(maja, 'get_list', { list_id })
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }

    const item = itemIn(await merge(['Mjölk', 'Milk']))
    expect(item.label_ids).toEqual([now, found].toSorted())

    const late = { list_id, item_id: milk.id, add_labels: [party], remove_labels: [found], change }
    await ask(maja, 'update_item', late)
    expect((await itemCalled('Mjölk')).label_ids).toEqual([now, party].toSorted())
  })

  it('is ticked off only when both were', async () => {
    const { ask, add, merge, elin, maja, list_id, itemCalled, shown } = openHome()
    const tick = async (who: typeof elin, name: string) =>
      ask(who, 'tick_item', { list_id, item_id: (await itemCalled(name)).id })
    await add({ name: 'Mjölk' }, { name: 'Milk' }, { name: 'Bröd' }, { name: 'Bread' })
    await tick(elin, 'Mjölk')
    await tick(elin, 'Bröd')
    await tick(elin, 'Bread')
    await tick(maja, 'Bread')

    await merge(['Mjölk', 'Milk'])
    const both = itemIn(await merge(['Bröd', 'Bread']))

    expect(await shown()).toEqual(['Mjölk', 'x Bröd'])
    expect(both.ticks.map(({ by }) => by.name).toSorted()).toEqual(['Elin Ek', 'Maja Ek'])
  })

  it('lets the id of the other work for it, also for what was done to it without a connection', async () => {
    const { ask, add, merge, elin, maja, list_id, itemCalled, shown } = openHome()
    await add({ name: 'Mjölk' }, { name: 'Milk' }, { name: 'Leche' })
    const [milk, leche] = [await itemCalled('Milk'), await itemCalled('Leche')]
    const { seen } = await ask(maja, 'get_list', { list_id })
    await merge(['Milk', 'Leche'])
    const item = itemIn(await merge(['Mjölk', 'Milk']))
    const late = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }

    await ask(maja, 'tick_item', { list_id, item_id: leche.id, change: late })

    expect(item.also_ids).toEqual([milk.id, leche.id].toSorted())
    expect(await shown()).toEqual(['Mjölk'])
    expect((await itemCalled('Mjölk')).touches.at(-1)).toMatchObject({
      did: 'ticked',
      by: { name: 'Maja Ek' },
    })
    expect(await ask(elin, 'merge_items', { list_id, item_id: item.id, other_id: milk.id })).toMatchObject({
      changes: [],
    })
  })

  it('takes away the notices about the other, and tells everyone who sees the list', async () => {
    const { ask, add, merge, elin, maja, list_id, itemCalled, changesDuring } = openHome()
    await add({ name: 'Mjölk' }, { name: 'Milk' })
    const { id: item_id } = await itemCalled('Milk')
    const { seen } = await ask(maja, 'get_list', { list_id })
    await ask(elin, 'add_comment', { item_id, text: 'Laktosfri' })
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(maja, 'remove_item', { list_id, item_id, change })
    const { id } = await itemCalled('Mjölk')
    expect((await ask(maja, 'list_notices', {})).notices).toHaveLength(1)

    const changes = await changesDuring(() => merge(['Mjölk', 'Milk']))

    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
    expect(changes.filter(({ kind }) => kind === 'item')).toEqual([
      { kind: 'item', object_id: id, account_id: null },
    ])
  })

  it('tells an app that a notice is gone with the row it was about', async () => {
    const { ask, add, merge, deps, elin, maja, list_id, itemCalled } = openHome()
    const app = makeApp(deps, maja, { rights: ['lists:read'], lists: 'every' })
    await add({ name: 'Mjölk' }, { name: 'Milk' })
    const { id: item_id } = await itemCalled('Milk')
    const { seen } = await ask(maja, 'get_list', { list_id })
    await ask(elin, 'add_comment', { item_id, text: 'Laktosfri' })
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(maja, 'remove_item', { list_id, item_id, change })
    const before = await ask(app, 'get_changes', { after: seen })
    const [notice] = before.changes.flatMap((one) => one.notice ?? [])

    await merge(['Mjölk', 'Milk'])

    const { changes } = await ask(app, 'get_changes', { after: before.seen })
    expect(notice).toBeDefined()
    expect(changes.filter(({ kind }) => kind === 'notice')).toMatchObject([{ id: notice?.id, notice: null }])
  })

  it('goes on counting what another app needs', async () => {
    const { ask, deps, elin, list_id, add, merge, shown } = openHome()
    const rights: Right[] = ['lists:write', 'pantry:write']
    const app = makeApp(deps, elin, { rights, lists: 'every', households: 'every', name: 'Sage Burner' })
    const need = async (amount: number) =>
      ask(app, 'replace_needs', { list_id, needs: [{ key: 'a', name: 'Milk', amount, unit: 'l' }] })
    await add({ name: 'Mjölk', amount: 1, unit: 'l' })
    await need(3)

    await merge(['Mjölk', 'Milk'])
    expect(await shown()).toEqual(['Mjölk 4 l'])

    await need(5)
    expect(await shown()).toEqual(['Mjölk 6 l'])
  })

  it.each([
    ['Mjölk', 'Milk'],
    ['Milk', 'Mjölk'],
  ])('goes on counting it beside a whole amount of the other, when %s stays', async (kept, gone) => {
    const { ask, deps, elin, list_id, add, merge, itemCalled, shown } = openHome()
    const rights: Right[] = ['lists:write', 'pantry:write']
    const app = makeApp(deps, elin, { rights, lists: 'every', households: 'every' })
    const need = async (amount: number) =>
      ask(app, 'replace_needs', { list_id, needs: [{ key: 'a', name: 'Milk', amount, unit: 'l' }] })
    await add({ name: 'Mjölk' })
    const { id: item_id } = await itemCalled('Mjölk')
    await ask(elin, 'set_item_amount', { list_id, item_id, amount: 2, unit: 'l' })
    await need(3)
    await merge([kept, gone])
    expect(await shown()).toEqual([`${kept} 5 l`])

    await need(10)
    expect(await shown()).toEqual([`${kept} 12 l`])
  })

  it.each([
    ['Mjölk', 'Milk'],
    ['Milk', 'Mjölk'],
  ])('takes the mark away that one of them had, when %s stays', async (kept, gone) => {
    const { ask, add, merge, elin, maja, list_id, itemCalled } = openHome()
    await add({ name: 'Mjölk' }, { name: 'Milk' })
    const { id: item_id } = await itemCalled('Milk')
    const { seen } = await ask(maja, 'get_list', { list_id })
    await ask(elin, 'add_comment', { item_id, text: 'Laktosfri' })
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(maja, 'remove_item', { list_id, item_id, change })
    expect((await itemCalled('Milk')).kept).not.toBe(null)

    await merge([kept, gone])

    expect((await itemCalled(kept)).kept).toBe(null)
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
    expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
  })

  it('goes with the thing that is still in the pantry', async () => {
    const { ask, elin, have, add, merge, itemCalled, thingCalled } = openHome()
    await have({ name: 'Mjölk' }, { name: 'Milk' })
    const [old, there] = [await thingCalled('Mjölk'), await thingCalled('Milk')]
    await add({ name: 'Mjölk' }, { name: 'Milk' })
    await ask(elin, 'remove_thing', { thing_id: old.id })

    await merge(['Mjölk', 'Milk'])

    expect((await itemCalled('Mjölk')).thing_id).toBe(there.id)
  })

  it('does not tell a guest what is at home by moving a need to something else', async () => {
    const { ask, answerTo, deps, elin, nils, list_id, have, merge, itemCalled, shown } = openHome()
    const app = makeApp(deps, elin, { rights: ['lists:write', 'pantry:write'], lists: 'every' })
    await have({ name: 'Kaviar', stock: [{ amount: 3, unit: 'kg' }] })
    await ask(app, 'replace_needs', { list_id, needs: [{ key: 'a', name: 'Ris', amount: 5, unit: 'kg' }] })
    await ask(nils, 'add_items', { list_id, items: [{ name: 'Kaviar' }, { name: 'Rice' }] })
    const [need, caviar, rice] = [
      await itemCalled('Ris'),
      await itemCalled('Kaviar'),
      await itemCalled('Rice'),
    ]
    const merging = async (item_id: string, other_id: string) =>
      answerTo(nils, 'merge_items', { list_id, item_id, other_id })

    expect(await merging(need.id, caviar.id)).toBe('not_allowed')
    expect(await merging(caviar.id, need.id)).toBe('not_allowed')
    expect(await merging(rice.id, need.id)).toBe('yes')
    expect(await shown()).toEqual(['Kaviar', 'Rice 5 kg'])

    await merge(['Kaviar', 'Rice'])
    expect(await shown()).toEqual(['Kaviar 2 kg'])
  })

  it('is for everyone who sees the list', async () => {
    const two = async ({ ask, elin, list_id }: House) => {
      const { changes } = await ask(elin, 'add_items', {
        list_id,
        items: [{ name: 'Mjölk' }, { name: 'Milk' }],
      })
      const [item_id = '', other_id = ''] = changes.map(({ id }) => id)

      return { list_id, item_id, other_id }
    }

    expect(await whoMay('merge_items', two)).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'yes',
      stranger: 'not_found',
    })
    expect(
      await whoMay('merge_items', async (house) => ({ ...(await two(house)), in_pantry_too: true })),
    ).toEqual({ runs: 'yes', member: 'yes', guest: 'not_allowed', stranger: 'not_found' })
  })

  it('refuses an item that is gone or on another list, and the pantry for an app that may not write there', async () => {
    const { ask, answerTo, deps, elin, household_id, list_id, add, itemCalled } = openHome()
    const elsewhere = makeList(deps, { maker: elin, household_id, name: 'Annat' })
    await add({ name: 'Mjölk' }, { name: 'Milk' }, { name: 'Bröd' })
    const { changes } = await ask(elin, 'add_items', { list_id: elsewhere, items: [{ name: 'Te' }] })
    const [item_id, other_id] = [(await itemCalled('Mjölk')).id, (await itemCalled('Bröd')).id]
    await ask(elin, 'remove_item', { list_id, item_id: other_id })
    const app = makeApp(deps, elin, { rights: ['lists:write'], lists: 'every' })

    expect(await answerTo(elin, 'merge_items', { list_id, item_id, other_id })).toBe('not_found')
    expect(await answerTo(elin, 'merge_items', { list_id, item_id, other_id: changes[0]?.id ?? '' })).toBe(
      'not_found',
    )
    const both = { list_id, item_id, other_id: (await itemCalled('Milk')).id }
    expect(await answerTo(app, 'merge_items', { ...both, in_pantry_too: true })).toBe('not_allowed')
    expect(await answerTo(app, 'merge_items', both)).toBe('yes')
  })
})

describe('remembering that two items are the same', () => {
  it('makes the two things in the pantry one', async () => {
    const { have, add, merge, things, itemCalled, stockOf } = openHome()
    await have(
      { name: 'Mjölk', stock: [{ amount: 1, unit: 'l' }] },
      { name: 'Milk', stock: [{ amount: 5, unit: 'dl' }] },
    )
    await add({ name: 'Mjölk' }, { name: 'Milk' })

    await merge(['Mjölk', 'Milk'], { in_pantry_too: true })

    const thing = only(await things())
    expect(thing).toMatchObject({ name: 'Mjölk', other_names: ['Milk'] })
    expect(stockOf(thing)).toEqual({ nowhere: '1.5 l' })
    expect((await itemCalled('Mjölk')).thing_id).toBe(thing.id)
  })

  it.each([
    ['Mjölk', { name: 'Mjölk', other_names: ['Milk'] }],
    ['Milk', { name: 'Milk', other_names: ['Mjölk'] }],
  ])('gives the one that is there, %s, the other name', async (name, expected) => {
    const { have, add, merge, things, shown, itemCalled } = openHome()
    await have({ name })
    await add({ name: 'Mjölk' }, { name: 'Milk' })

    await merge(['Mjölk', 'Milk'], { in_pantry_too: true })
    await add({ name: 'Milk', amount: 1, unit: 'l' })

    const thing = only(await things())
    expect(thing).toMatchObject(expected)
    expect((await itemCalled('Mjölk')).thing_id).toBe(thing.id)
    expect(await shown()).toEqual(['Mjölk 1 l'])
  })

  it('leaves the pantry alone when neither is there, and when nobody asked', async () => {
    const { have, add, merge, things } = openHome()
    await have({ name: 'Te' }, { name: 'Tea' })
    await add({ name: 'Mjölk' }, { name: 'Milk' }, { name: 'Te' }, { name: 'Tea' })

    await merge(['Mjölk', 'Milk'], { in_pantry_too: true })
    await merge(['Te', 'Tea'])

    expect((await things()).map(({ name, other_names }) => [name, other_names])).toEqual([
      ['Te', []],
      ['Tea', []],
    ])
  })
})

describe('merging two things in the pantry', () => {
  it('adds up what there is in each place, and keeps what is only in one', async () => {
    const { ask, elin, have, place, mergeInPantry, thingCalled, stockOf } = openHome()
    const [fridge, cellar, shelf] = [await place('Kylen'), await place('Källaren'), await place('Hyllan')]
    await have(
      {
        name: 'Mjölk',
        stock: [
          { place_id: fridge, amount: 1, unit: 'l', spot: 'Dörren' },
          { place_id: cellar, amount: 2, unit: 'l' },
        ],
      },
      {
        name: 'Milk',
        stock: [
          { place_id: fridge, amount: 5, unit: 'dl', spot: 'Överst' },
          { place_id: shelf, amount: 1, unit: 'paket' },
        ],
      },
    )
    const { id: thing_id } = await thingCalled('Mjölk')
    await ask(elin, 'use_up', { thing_id, place_id: cellar })

    await mergeInPantry(['Mjölk', 'Milk'])

    const thing = await thingCalled('Mjölk')
    expect(stockOf(thing)).toEqual({ [fridge]: '1.5 l', [cellar]: 'out', [shelf]: '1 pkt' })
    expect(thing.stock.find(({ place_id }) => place_id === fridge)?.spot).toBe('Dörren, Överst')
  })

  it.each([
    ['R2, R3', 'r3', 'R2, R3'],
    ['C', ' c', 'C'],
    ['', 'C', 'C'],
    ['C', '', 'C'],
    ['R2', 'R3, R2', 'R2, R3'],
  ])('is in both of the spots, each of them once: %s and %s', async (spot, other, both) => {
    const { have, place, mergeInPantry, thingCalled } = openHome()
    const place_id = await place('Lådorna')
    await have(
      { name: 'Mjölk', stock: [{ place_id, spot }] },
      { name: 'Milk', stock: [{ place_id, spot: other }] },
    )
    await mergeInPantry(['Mjölk', 'Milk'])

    expect((await thingCalled('Mjölk')).stock).toMatchObject([{ place_id, spot: both }])
  })

  it('is not in the spot of the one that is out', async () => {
    const { have, mergeInPantry, thingCalled } = openHome()
    await have(
      { name: 'Mjölk', stock: [{ level: 'out', spot: 'A' }] },
      { name: 'Milk', stock: [{ level: 'not_counted', spot: 'B' }] },
    )
    await mergeInPantry(['Mjölk', 'Milk'])

    expect((await thingCalled('Mjölk')).stock).toMatchObject([{ level: 'not_counted', spot: 'B' }])
  })

  it.each<[string, NewThing['stock'], NewThing['stock'], string, number]>([
    ['plenty and some', [{ level: 'plenty' }], [{ amount: 1, unit: 'l' }], 'plenty', 0],
    ['none and some', [{ level: 'out' }], [{ amount: 1, unit: 'l' }], '1 l', 0],
    ['some without an amount', [{ level: 'some' }], [{ amount: 1, unit: 'l' }], '1 l', 1],
    ['none and nobody knows', [{ level: 'out' }], [{ level: 'not_counted' }], 'not_counted', 0],
    [
      'units that do not add up',
      [{ amount: 1, unit: 'paket' }],
      [{ amount: 1, unit: 'l' }],
      '1 l + 1 pkt',
      1,
    ],
  ])('knows what %s is together', async (_, stock, others, expected, added) => {
    const { have, mergeInPantry, thingCalled, stockOf } = openHome()
    await have({ name: 'Mjölk', ...(stock && { stock }) }, { name: 'Milk', ...(others && { stock: others }) })

    await mergeInPantry(['Mjölk', 'Milk'])

    const thing = await thingCalled('Mjölk')
    expect(stockOf(thing)).toEqual({ nowhere: expected })
    expect(thing.stock[0]?.added).toHaveLength(added)
  })

  it('counts what is only used up in one of them as gone', async () => {
    const { ask, elin, have, mergeInPantry, thingCalled, stockOf } = openHome()
    await have(
      { name: 'Mjölk', stock: [{ amount: 1, unit: 'l' }] },
      { name: 'Milk', stock: [{ amount: 3, unit: 'l' }] },
      { name: 'Te' },
      { name: 'Tea', stock: [{ amount: 3, unit: 'paket' }] },
    )
    for (const name of ['Milk', 'Tea']) {
      await ask(elin, 'use_up', { thing_id: (await thingCalled(name)).id, place_id: null })
    }

    await mergeInPantry(['Mjölk', 'Milk'])
    await mergeInPantry(['Te', 'Tea'])

    expect(stockOf(await thingCalled('Mjölk'))).toEqual({ nowhere: '1 l' })
    expect(stockOf(await thingCalled('Te'))).toEqual({ nowhere: 'out' })
  })

  it('counts from the last time that somebody did something there', async () => {
    const { ask, elin, maja, household_id, have, mergeInPantry, thingCalled } = openHome()
    await have({ name: 'Mjölk', stock: [{ amount: 1, unit: 'l' }] })
    await ask(maja, 'add_things', {
      household_id,
      things: [{ name: 'Milk', stock: [{ amount: 1, unit: 'l' }] }],
    })
    const counted = (await thingCalled('Milk')).stock[0]?.counted_at
    await ask(elin, 'add_comment', { thing_id: (await thingCalled('Mjölk')).id, text: 'Laktosfri' })

    await mergeInPantry(['Mjölk', 'Milk'])

    expect((await thingCalled('Mjölk')).stock[0]).toMatchObject({
      counted_at: counted,
      counted_by: { name: 'Maja Ek' },
    })
  })

  it('keeps both names, notes and comments, and fills in what the first did not have', async () => {
    const { ask, elin, have, mergeInPantry, thingCalled, things } = openHome()
    await have(
      { name: 'Mjölk', other_names: ['Lättmjölk'], note: 'Laktosfri' },
      { name: 'Milk', other_names: ['lättmjölk', 'Leche'], note: 'Ekologisk', grams_per_dl: 103 },
    )
    await ask(elin, 'add_comment', { thing_id: (await thingCalled('Milk')).id, text: 'Den blå' })

    await mergeInPantry(['Mjölk', 'Milk'])

    expect(only(await things())).toMatchObject({
      name: 'Mjölk',
      other_names: ['Lättmjölk', 'Milk', 'Leche'],
      note: 'Laktosfri\nEkologisk',
      grams_per_dl: 103,
      comments: [{ text: 'Den blå' }],
    })
  })

  it.each([
    ['Salt', 'Salt till burnen'],
    ['Salt till burnen', 'Salt'],
  ])('is always at home, and not kept in the pantry, if either was, when %s stays', async (kept, gone) => {
    const { have, mergeInPantry, thingCalled } = openHome()
    await have({ name: 'Salt', always_at_home: true }, { name: 'Salt till burnen', skips_pantry: true })

    await mergeInPantry([kept, gone])

    expect(await thingCalled(kept)).toMatchObject({ always_at_home: true, skips_pantry: true })
  })

  it('takes the mark away that one of them had', async () => {
    const { ask, elin, maja, household_id, have, mergeInPantry, thingCalled } = openHome()
    await have({ name: 'Mjölk' }, { name: 'Milk' })
    const { id: thing_id } = await thingCalled('Mjölk')
    const { seen } = await ask(maja, 'get_pantry', { household_id })
    await ask(elin, 'add_comment', { thing_id, text: 'Laktosfri' })
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen }
    await ask(maja, 'remove_thing', { thing_id, change })
    expect((await thingCalled('Mjölk')).kept).not.toBe(null)

    await mergeInPantry(['Mjölk', 'Milk'])

    expect((await thingCalled('Mjölk')).kept).toBe(null)
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
  })

  it('moves what is on the lists to it, and tells those who follow them', async () => {
    const { ask, elin, household_id, have, add, mergeInPantry, thingCalled, items, changesDuring } =
      openHome()
    await have({ name: 'Mjölk' }, { name: 'Milk' })
    const { id: other_id } = await thingCalled('Milk')
    await add({ name: 'Mellanmjölk', thing_id: other_id }, { name: 'Bröd' })

    const changes = await changesDuring(() => mergeInPantry(['Mjölk', 'Milk']))

    const { id } = await thingCalled('Mjölk')
    const [item] = (await items()).filter(({ name }) => name === 'Mellanmjölk')
    expect(item?.thing_id).toBe(id)
    expect(changes.map(({ kind, object_id }) => [kind, object_id])).toEqual([
      ['thing', id],
      ['item', item?.id],
    ])
    expect((await ask(elin, 'get_thing', { thing_id: other_id })).thing.id).toBe(id)
    expect((await ask(elin, 'find_things', { household_id, q: 'milk' })).things).toHaveLength(1)
  })

  it('counts what is at home of both for what another app needs', async () => {
    const { ask, deps, elin, list_id, have, mergeInPantry, shown } = openHome()
    const rights: Right[] = ['lists:write', 'pantry:write']
    const app = makeApp(deps, elin, { rights, lists: 'every', households: 'every', name: 'Sage Burner' })
    await have(
      { name: 'Mjölk', stock: [{ amount: 1, unit: 'l' }] },
      { name: 'Milk', stock: [{ amount: 1, unit: 'l' }] },
    )
    await ask(app, 'replace_needs', { list_id, needs: [{ key: 'a', name: 'Milk', amount: 5, unit: 'l' }] })
    expect(await shown()).toEqual(['Milk 4 l'])

    await mergeInPantry(['Mjölk', 'Milk'])

    expect(await shown()).toEqual(['Milk 3 l'])
  })

  it('is for the household, and only for things in the same one', async () => {
    const two = async ({ ask, elin, household_id }: House) => {
      const things = [{ name: 'Mjölk' }, { name: 'Milk' }]
      const { changes } = await ask(elin, 'add_things', { household_id, things })
      const [thing_id = '', other_id = ''] = changes.map(({ id }) => id)

      return { thing_id, other_id }
    }
    const house = openHome()
    const cabin = makeHousehold(house.deps, { name: 'Stugan', runs: [house.elin] })
    const { thing_id } = await two(house)
    const { other_id } = await two({ ...house, household_id: cabin })

    expect(await whoMay('merge_things', two)).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'not_found',
      stranger: 'not_found',
    })
    expect(await house.answerTo(house.elin, 'merge_things', { thing_id, other_id })).toBe('bad_request')
    await house.ask(house.elin, 'remove_thing', { thing_id })
    const { id } = await house.thingCalled('Milk')
    const gone = { thing_id: id, other_id: thing_id }
    expect(await house.answerTo(house.elin, 'merge_things', gone)).toBe('not_found')
  })
})
