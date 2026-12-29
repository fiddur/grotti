import { expect, it } from 'vitest'

import type { Deps } from '../deps.ts'

import { only, openHome } from '../testing/home.ts'

const litres = (amount: number) => ({ amount, unit: 'l' })

const later = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString()

const nowhere = { place_id: null }

const names = ['Mjölk', 'Milk', 'Leche'] as const

type Name = (typeof names)[number]

const amounts = { Mjölk: 100, Milk: 10, Leche: 1 }

const lateSince = (seen: number) => (minutes: number) => ({
  change: { id: crypto.randomUUID(), made_at: later(minutes), seen },
})

const openPantry = async (all: readonly Name[] = ['Mjölk', 'Milk'], overrides: Partial<Deps> = {}) => {
  const home = openHome(overrides)
  const { ask, maja, household_id, add, have, items, mergeInPantry, things, stockOf } = home
  await have(...all.map((name) => ({ name, stock: [litres(amounts[name])] })))
  await add(...all.map((name) => ({ name })))
  const found = await things()
  const idOf = (name: Name): string => only(found.filter((one) => one.name === name)).id
  const rows = await items()
  const rowOf = (name: Name): string => only(rows.filter((one) => one.name === name)).id
  const { seen } = await ask(maja, 'get_pantry', { household_id })
  const mergeInto = async (...others: Name[]) => {
    for (const name of others) await mergeInPantry(['Mjölk', name])
  }
  const left = async () => stockOf(only(await things()))
  const mark = async () => {
    const { kept } = only(await things())

    return kept === null ? null : `${kept.removal.by.name} ${kept.removal.did}`
  }

  return { ...home, idOf, late: lateSince(seen), left, mark, mergeInto, rowOf }
}

const openList = async (all: readonly Name[] = ['Mjölk', 'Milk']) => {
  const home = openHome()
  const { ask, maja, list_id, add, items, merge } = home
  await add(...all.map((name) => ({ name, ...litres(amounts[name]) })))
  const rows = await items()
  const on = (name: Name) => ({ list_id, item_id: only(rows.filter((one) => one.name === name)).id })
  const { seen } = await ask(maja, 'get_list', { list_id })
  const mergeInto = async (...others: Name[]) => {
    for (const name of others) await merge(['Mjölk', name])
  }

  return { ...home, late: lateSince(seen), mergeInto, on }
}

const usedUpButCounted = async ({ ask, elin, maja, idOf, late }: Awaited<ReturnType<typeof openPantry>>) => {
  const milk = { thing_id: idOf('Milk'), ...nowhere }
  await ask(elin, 'set_stock', { ...milk, level: 'some', ...litres(20), ...late(1) })
  await ask(maja, 'use_up', { ...milk, ...late(2) })
}

it('shows again that one of two was used up, when whoever removed it brings it back', async () => {
  const pantry = await openPantry()
  const { ask, elin, idOf, late, left, mark, mergeInto } = pantry
  await mergeInto('Milk')
  await usedUpButCounted(pantry)
  await ask(elin, 'remove_thing', { thing_id: idOf('Milk'), ...late(3) })
  expect(await mark()).toBe(null)

  await ask(elin, 'restore_thing', { thing_id: idOf('Milk'), ...late(4) })
  expect(await left()).toEqual({ nowhere: '120 l' })
  expect(await mark()).toBe('Maja Ek used_up')
})

it('forgets that one of three was used up, when it is removed', async () => {
  const pantry = await openPantry(names)
  const { ask, elin, idOf, late, left, mark, mergeInto } = pantry
  await mergeInto('Milk', 'Leche')
  await usedUpButCounted(pantry)
  expect(await mark()).toBe('Maja Ek used_up')

  await ask(elin, 'remove_thing', { thing_id: idOf('Milk'), ...late(3) })
  expect(await left()).toEqual({ nowhere: '101 l' })
  expect(await mark()).toBe(null)
})

it('forgets that one was used up, when whoever counted it uses it up too', async () => {
  const pantry = await openPantry()
  const { ask, elin, idOf, late, left, mark, mergeInto } = pantry
  await mergeInto('Milk')
  await usedUpButCounted(pantry)
  await ask(elin, 'use_up', { thing_id: idOf('Milk'), ...nowhere, ...late(3) })
  expect(await left()).toEqual({ nowhere: '100 l' })
  expect(await mark()).toBe(null)
})

it.each<[string, (pantry: Awaited<ReturnType<typeof openPantry>>) => Promise<unknown>]>([
  [
    'put it away',
    async ({ ask, maja, list_id, late, rowOf }) =>
      ask(maja, 'put_away', { list_id, items: [{ item_id: rowOf('Milk'), ...litres(4) }], ...late(3) }),
  ],
  [
    'add it',
    async ({ ask, maja, household_id, late }) =>
      ask(maja, 'add_things', { household_id, things: [{ name: 'Milk', stock: [litres(4)] }], ...late(3) }),
  ],
])('does not bring back what somebody removed themself, when they %s again', async (_, putIn) => {
  const pantry = await openPantry()
  const { ask, elin, maja, idOf, late, left, mark, mergeInto } = pantry
  await mergeInto('Milk')
  await ask(elin, 'remove_thing', { thing_id: idOf('Milk'), ...late(1) })
  await ask(maja, 'remove_thing', { thing_id: idOf('Milk'), ...late(2) })
  await putIn(pantry)
  expect(await left()).toEqual({ nowhere: '104 l' })
  expect(await mark()).toBe(null)
})

it('brings back two of three that somebody who knew of the two removed', async () => {
  const { ask, elin, maja, household_id, list_id, idOf, late, left, mark, mergeInto, rowOf } =
    await openPantry(names)
  await mergeInto('Milk')
  const { seen } = await ask(elin, 'get_pantry', { household_id })
  await mergeInto('Leche')
  await ask(elin, 'remove_thing', { thing_id: idOf('Mjölk'), ...lateSince(seen)(1) })
  await ask(maja, 'remove_thing', { thing_id: idOf('Leche'), ...late(2) })
  await ask(maja, 'put_away', { list_id, items: [{ item_id: rowOf('Mjölk'), ...litres(5) }], ...late(3) })
  expect(await left()).toEqual({ nowhere: '115 l' })
  expect(await mark()).toBe('Elin Ek removed')
})

it('brings back a thing that somebody else removed, for a row with its former name', async () => {
  const { ask, elin, maja, list_id, idOf, late, left, mark, rowOf } = await openPantry()
  await ask(elin, 'update_thing', { thing_id: idOf('Mjölk'), name: 'Lättmjölk' })
  await ask(elin, 'merge_things', { thing_id: idOf('Mjölk'), other_id: idOf('Milk') })
  await ask(elin, 'remove_thing', { thing_id: idOf('Mjölk'), ...late(1) })
  await ask(maja, 'remove_thing', { thing_id: idOf('Milk'), ...late(2) })
  await ask(maja, 'put_away', { list_id, items: [{ item_id: rowOf('Mjölk'), ...litres(5) }], ...late(3) })
  expect(await left()).toEqual({ nowhere: '105 l' })
  expect(await mark()).toBe('Elin Ek removed')
})

it('keeps the one that somebody who knew brought back, when it is removed without knowing that', async () => {
  const { ask, elin, maja, idOf, late, left, mark, mergeInto } = await openPantry()
  await mergeInto('Milk')
  await ask(maja, 'remove_thing', { thing_id: idOf('Milk'), ...late(1) })
  await ask(maja, 'remove_thing', { thing_id: idOf('Mjölk'), ...late(2) })
  await ask(elin, 'restore_thing', { thing_id: idOf('Mjölk') })
  expect(await left()).toEqual({ nowhere: '100 l' })

  await ask(elin, 'add_comment', { thing_id: idOf('Milk'), text: 'Lactose free', ...late(3) })
  expect(await left()).toEqual({ nowhere: '110 l' })
  await ask(maja, 'remove_thing', { thing_id: idOf('Mjölk'), ...late(4) })
  expect(await left()).toEqual({ nowhere: '110 l' })
  expect(await mark()).toBe('Maja Ek removed')
})

it('does not show that one was used up, when somebody who knew has counted since', async () => {
  const clock = { at: Date.now() }
  const { ask, elin, maja, idOf, late, left, mark, mergeInto } = await openPantry(['Mjölk', 'Milk'], {
    now: () => new Date(clock.at),
  })
  clock.at += 60_000
  await ask(elin, 'set_stock', { thing_id: idOf('Milk'), ...nowhere, level: 'some', ...litres(20) })
  await mergeInto('Milk')
  clock.at += 120_000
  await ask(elin, 'set_stock', { thing_id: idOf('Mjölk'), ...nowhere, level: 'some', ...litres(7) })
  await ask(maja, 'use_up', { thing_id: idOf('Milk'), ...nowhere, ...late(2) })
  expect(await left()).toEqual({ nowhere: '7 l' })
  expect(await mark()).toBe(null)
})

const openWithPlace = async () => {
  const home = openHome()
  const { ask, maja, household_id, list_id, add, have, itemCalled, mergeInPantry, place, thingCalled } = home
  const place_id = await place('Kylen')
  await have({ name: 'Mjölk', stock: [litres(100)] }, { name: 'Milk', stock: [{ place_id, ...litres(10) }] })
  await add({ name: 'Milk' })
  const { id: thing_id } = await thingCalled('Milk')
  const { id: item_id } = await itemCalled('Milk')
  const { seen } = await ask(maja, 'get_pantry', { household_id })
  await mergeInPantry(['Mjölk', 'Milk'])

  return { ...home, item_id, late: lateSince(seen), list_id, place_id, thing_id }
}

it.each<[string, string, (home: Awaited<ReturnType<typeof openWithPlace>>) => Promise<unknown>]>([
  [
    'writes a comment',
    '110 l',
    async ({ ask, elin, thing_id, late }) => ask(elin, 'add_comment', { thing_id, text: 'x', ...late(3) }),
  ],
  [
    'puts it away',
    '115 l',
    async ({ ask, elin, item_id, list_id, late }) =>
      ask(elin, 'put_away', { list_id, items: [{ item_id, ...litres(5) }], ...late(3) }),
  ],
])('brings back what was in a place that is gone, when somebody %s', async (_, expected, change) => {
  const home = await openWithPlace()
  const { ask, elin, maja, late, place_id, stockOf, thing_id, things } = home
  await ask(maja, 'remove_thing', { thing_id, ...late(1) })
  await ask(elin, 'remove_place', { place_id })
  expect(stockOf(only(await things()))).toEqual({ nowhere: '100 l' })

  await change(home)
  const back = only(await things())
  expect(stockOf(back)).toEqual({ nowhere: expected })
  expect(back.kept?.removal.by.name).toBe('Maja Ek')
})

it('has no mark for a place that is gone', async () => {
  const { ask, elin, maja, late, place_id, stockOf, thing_id, things } = await openWithPlace()
  await ask(elin, 'set_stock', { thing_id, place_id, level: 'some', ...litres(20), ...late(1) })
  await ask(maja, 'use_up', { thing_id, place_id, ...late(2) })
  await ask(elin, 'remove_thing', { thing_id, ...late(3) })
  await ask(elin, 'remove_place', { place_id })
  await ask(elin, 'restore_thing', { thing_id, ...late(4) })
  const back = only(await things())
  expect(back.kept).toBe(null)
  expect(stockOf(back)).toEqual({ nowhere: '120 l' })
})

it('does not bring back the row that somebody removed themself, when they add it again', async () => {
  const { ask, maja, list_id, items, late, mergeInto, on, shown } = await openList()
  await mergeInto('Milk')
  await ask(maja, 'remove_item', { ...on('Mjölk'), ...late(1) })
  await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk', ...litres(4) }], ...late(2) })
  expect(await shown()).toEqual(['Mjölk 14 l'])
  expect(only(await items()).kept).toBe(null)
})

it('has nothing left of three rows when each of them has been bought or removed', async () => {
  const { ask, elin, maja, list_id, late, mergeInto, on, shown } = await openList(names)
  await mergeInto('Milk', 'Leche')
  await ask(elin, 'remove_item', { ...on('Leche'), ...late(1) })
  await ask(maja, 'tick_item', { ...on('Mjölk'), ...late(2) })
  await ask(maja, 'clear_ticked', { list_id, item_ids: [on('Mjölk').item_id], ...late(3) })
  expect(await shown()).toEqual(['Mjölk 10 l'])

  await ask(elin, 'remove_item', { ...on('Milk'), ...late(4) })
  expect(await shown()).toEqual([])
})

it('has nothing left of three rows when the last is put away after the others were bought', async () => {
  const { ask, elin, maja, list_id, late, mergeInto, on, shown } = await openList(names)
  await mergeInto('Milk', 'Leche')
  for (const { who, name, minutes } of [
    { who: elin, name: 'Mjölk', minutes: 1 },
    { who: maja, name: 'Milk', minutes: 3 },
  ] as const) {
    await ask(who, 'tick_item', { ...on(name), ...late(minutes) })
    await ask(who, 'clear_ticked', { list_id, item_ids: [on(name).item_id], ...late(minutes + 1) })
  }
  const { item_id } = on('Leche')
  await ask(maja, 'put_away', { list_id, items: [{ item_id, ...litres(1) }], ...late(5) })
  expect(await shown()).toEqual([])
})
