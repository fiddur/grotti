import { expect, it } from 'vitest'

import type { TimedHouse } from '../testing/browsers.ts'
import type { Making } from './waiting.ts'

import { puttingAway } from '../pantry/putting.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { newId } from './new-id.ts'

const placeIn = async (house: TimedHouse, name: string): Promise<string> => {
  const { places } = await house.ask(house.elin, 'add_place', { household_id: house.household_id, name })

  return places.find((place) => place.name === name)?.id ?? ''
}

const startTwo = async () => {
  const house = openTimedHouse()
  const larder = await placeIn(house, 'Skafferiet')
  const cellar = await placeIn(house, 'Källarhyllan')
  const elin = openBrowser(house, house.elin)
  const maja = openBrowser(house, house.maja)
  await elin.make({
    operation: 'add_things',
    input: {
      household_id: house.household_id,
      things: [{ id: newId(), name: 'Grötris', stock: [{ place_id: larder, amount: 300, unit: 'g' }] }],
    },
  })
  await elin.catchUp()
  await maja.catchUp()
  const thing_id = maja.thing('Grötris')?.id ?? ''

  return { house, elin, maja, larder, cellar, thing_id }
}

type Two = Awaited<ReturnType<typeof startTwo>>

const buy = async (
  { house, elin }: Pick<Two, 'house' | 'elin'>,
  name: string,
  amount: number,
  unit: string,
) => {
  const { list_id } = house
  const id = newId()
  await elin.make({ operation: 'add_items', input: { list_id, items: [{ id, name, amount, unit }] } })
  await elin.make({ operation: 'tick_item', input: { list_id, item_id: id } })

  return id
}

const putAway = (
  { house }: Pick<Two, 'house'>,
  item_id: string,
  place_id: string,
  amount: number,
): Making => ({
  operation: 'put_away',
  input: { list_id: house.list_id, items: [{ item_id, place_id, amount, unit: 'g' }] },
})

const amountsOf = ({ elin, maja }: Two, name: string) =>
  [elin, maja].map((one) =>
    one.thing(name)?.stock.map(({ place_id, level, amounts }) => ({ place_id, level, amounts })),
  )

const whileElinIsAway = async (two: Two, elins: Making[], majas: Making[]) => {
  const { house, elin, maja } = two
  elin.state.is_online = false
  house.pass(1)
  await elin.make(...elins)
  expect((await elin.catchUp()).contact).toBe('no_connection')
  house.pass(1)
  await maja.make(...majas)
  await maja.catchUp()
  elin.state.is_online = true
  house.pass(1)
  const outcome = await elin.catchUp()
  await maja.catchUp()
  expect([...elin.store.now().waiting, ...maja.store.now().waiting]).toEqual([])

  return outcome
}

it('shows the pantry to those in the household, and to nobody else', async () => {
  const { house, elin, maja } = await startTwo()
  const nils = openBrowser(house, house.nils)
  await nils.catchUp()

  for (const one of [elin, maja]) {
    expect(one.pantry()?.places.map(({ name }) => name)).toEqual(['Skafferiet', 'Källarhyllan'])
    expect(one.pantry()?.things.map(({ name }) => name)).toEqual(['Grötris'])
  }
  expect(nils.store.now().lists).toHaveLength(1)
  expect(nils.store.now().pantries).toEqual([])
})

it('forgets the pantry of a household that somebody left', async () => {
  const { house, maja } = await startTwo()
  await house.ask(house.maja, 'leave_household', { household_id: house.household_id })
  await maja.catchUp()

  expect(maja.store.now().pantries).toEqual([])
})

it('puts the shopping in the pantry before it is sent, and has the same afterwards', async () => {
  const two = await startTwo()
  const { house, elin, larder, cellar } = two
  elin.state.is_online = false
  house.pass(1)
  const rice = await buy(two, 'Grötris', 1000, 'g')
  const flour = await buy(two, 'Mandelmjöl', 500, 'g')
  const soap = await buy(two, 'Diskmedel', 1, 'flaska')
  const thing_id = newId()
  await elin.make(
    {
      operation: 'add_things',
      input: { household_id: house.household_id, things: [{ id: thing_id, name: 'Mandelmjöl' }] },
    },
    {
      operation: 'put_away',
      input: {
        list_id: house.list_id,
        items: [
          { item_id: rice, place_id: cellar, amount: 700, unit: 'g' },
          { item_id: rice, place_id: larder, amount: 300, unit: 'g' },
          { item_id: flour, place_id: larder, amount: 500, unit: 'g' },
          { item_id: soap, skip_pantry: true },
        ],
      },
    },
    { operation: 'use_up', input: { thing_id, place_id: larder } },
    {
      operation: 'set_stock',
      input: { thing_id, place_id: cellar, level: 'some', amount: 400, unit: 'g' },
    },
  )
  const shown = () => ({
    items: elin.shown(house.list_id)?.items,
    things: elin.pantry()?.things.map(({ name, stock, skips_pantry, usual_place_id }) => ({
      name,
      skips_pantry,
      usual_place_id,
      stock: stock.map(({ place_id, level, amounts }) => ({ place_id, level, amounts })),
    })),
  })
  const before = shown()

  expect(before.items).toEqual([])
  expect(before.things?.map(({ name, skips_pantry }) => [name, skips_pantry])).toEqual([
    ['Diskmedel', true],
    ['Grötris', false],
    ['Mandelmjöl', false],
  ])
  expect(before.things?.[1]?.stock.flatMap(({ amounts }) => amounts)).toEqual(
    expect.arrayContaining([
      { amount: 700, unit: 'g' },
      { amount: 600, unit: 'g' },
    ]),
  )
  elin.state.is_online = true
  await elin.catchUp()

  expect(elin.store.now().waiting).toEqual([])
  expect(shown()).toEqual(before)
  await elin.sync.clear()
  await elin.catchUp()
  expect(shown()).toEqual(before)
})

it('counts it once when both put the same thing away', async () => {
  const two = await startTwo()
  const { elin, maja, larder, cellar } = two
  const item_id = await buy(two, 'Grötris', 1000, 'g')
  await elin.catchUp()
  await maja.catchUp()
  await whileElinIsAway(two, [putAway(two, item_id, cellar, 1000)], [putAway(two, item_id, cellar, 900)])

  const rice = [
    { place_id: larder, level: 'some', amounts: [{ amount: 300, unit: 'g' }] },
    { place_id: cellar, level: 'some', amounts: [{ amount: 900, unit: 'g' }] },
  ]
  for (const stock of amountsOf(two, 'Grötris')) {
    expect(stock).toHaveLength(2)
    expect(stock).toEqual(expect.arrayContaining(rice))
  }
})

it('takes the count that was made last, not the one that was sent last', async () => {
  const two = await startTwo()
  const { larder: place_id, thing_id } = two
  const count = (amount: number): Making => ({
    operation: 'set_stock',
    input: { thing_id, place_id, level: 'some', amount, unit: 'g' },
  })
  await whileElinIsAway(two, [count(100)], [count(200)])

  for (const stock of amountsOf(two, 'Grötris')) {
    expect(stock).toEqual([{ place_id, level: 'some', amounts: [{ amount: 200, unit: 'g' }] }])
  }
})

it('moves everything that is there', async () => {
  const two = await startTwo()
  const { elin, larder, cellar, thing_id } = two
  await elin.make({
    operation: 'move_stock',
    input: { thing_id, from_place_id: larder, to_place_id: cellar },
  })
  const there = () =>
    elin.thing('Grötris')?.stock.flatMap(({ place_id, amounts }) => (amounts.length > 0 ? [place_id] : []))

  expect(there()).toEqual([cellar])
  await elin.catchUp()
  expect(there()).toEqual([cellar])
})

it('keeps and marks what one removed and the other counted, and lets anyone decide', async () => {
  const two = await startTwo()
  const { elin, maja, larder: place_id, thing_id } = two
  const { sent } = await whileElinIsAway(
    two,
    [{ operation: 'remove_thing', input: { thing_id } }],
    [{ operation: 'set_stock', input: { thing_id, place_id, level: 'plenty' } }],
  )

  expect(sent.kept).toEqual([
    { path: `/pantry/things/${thing_id}`, name: 'Grötris', who: 'Maja Ek', is_used_up: false },
  ])
  for (const { store, thing } of [elin, maja]) {
    expect(thing('Grötris')?.kept?.removal.by.name).toBe('Elin Ek')
    expect(store.now().notices.map(({ kind, name }) => ({ kind, name }))).toEqual([
      { kind: 'thing_kept', name: 'Grötris' },
    ])
  }
  await maja.make({ operation: 'resolve_kept', input: { thing_id, keep: false } })
  expect(maja.thing('Grötris')).toBeUndefined()
  await maja.catchUp()
  await elin.catchUp()
  expect(elin.thing('Grötris')).toBeUndefined()
  expect(elin.store.now().notices).toEqual([])
})

it('keeps what one used up and the other had filled up without them knowing', async () => {
  const two = await startTwo()
  const { house, elin, maja, larder: place_id, thing_id } = two
  elin.state.is_online = false
  house.pass(1)
  await maja.make({
    operation: 'set_stock',
    input: { thing_id, place_id, level: 'some', amount: 2, unit: 'kg' },
  })
  await maja.catchUp()
  house.pass(1)
  await elin.make({ operation: 'use_up', input: { thing_id, place_id } })
  expect(elin.thing('Grötris')?.stock[0]?.level).toBe('out')
  elin.state.is_online = true
  const { sent } = await elin.catchUp()
  await maja.catchUp()

  expect(sent.kept).toMatchObject([{ name: 'Grötris', who: 'Maja Ek', is_used_up: true }])
  const full = [{ place_id, level: 'some', amounts: [{ amount: 2, unit: 'kg' }] }]
  expect(amountsOf(two, 'Grötris')).toEqual([full, full])

  await maja.make({ operation: 'resolve_kept', input: { thing_id, keep: true } })
  expect(maja.thing('Grötris')?.kept).toBeNull()
  await maja.catchUp()
  await elin.catchUp()
  expect(elin.thing('Grötris')?.kept).toBeNull()
  expect(amountsOf(two, 'Grötris')).toEqual([full, full])
})

it('brings a removed thing back', async () => {
  const { house, elin, maja, thing_id } = await startTwo()
  await maja.make({ operation: 'remove_thing', input: { thing_id } })
  await maja.catchUp()
  await elin.catchUp()
  expect(elin.thing('Grötris')).toBeUndefined()
  house.pass(1)
  await elin.make({ operation: 'restore_thing', input: { thing_id } })
  expect(elin.thing('Grötris')?.stock).toHaveLength(1)
  await elin.catchUp()
  await maja.catchUp()
  expect(maja.thing('Grötris')?.stock).toHaveLength(1)
})

it('adds to what is on the list when a thing is written by another of its names, so that nothing left to buy goes away', async () => {
  const two = await startTwo()
  const { house, elin, maja, larder, thing_id } = two
  const { list_id } = house
  await elin.make({ operation: 'update_thing', input: { thing_id, other_names: ['rundkornigt ris'] } })
  await elin.make({
    operation: 'add_items',
    input: { list_id, items: [{ id: newId(), name: 'Grötris', amount: 3, unit: 'kg' }] },
  })
  await elin.catchUp()
  elin.state.is_online = false
  house.pass(1)
  await buy(two, 'rundkornigt ris', 500, 'g')
  const shown = elin.item('Grötris')
  expect(shown?.total).toEqual([{ amount: 3.5, unit: 'kg' }])
  expect(elin.item('rundkornigt ris')).toBeUndefined()
  await elin.make(putAway(two, shown?.id ?? '', larder, 3500))
  const before = elin.thing('Grötris')?.stock

  elin.state.is_online = true
  await elin.catchUp()
  await maja.catchUp()
  expect(elin.store.now().waiting).toEqual([])
  expect(elin.item('Grötris')).toBeUndefined()
  expect(maja.thing('Grötris')?.stock.map(({ amounts }) => amounts)).toEqual(
    before?.map(({ amounts }) => amounts),
  )
})

const shownItems = ({ elin, house }: Two) =>
  (elin.shown(house.list_id)?.items ?? [])
    .map(({ name, total, thing_id }) => ({ name, total, thing_id }))
    .toSorted((one, other) => (one.name < other.name ? -1 : 1))

it.each<[string, (two: Two) => Making[]]>([
  [
    'an item gets another name, and more of the first is added',
    ({ house: { list_id } }) => {
      const id = newId()

      return [
        {
          operation: 'add_items',
          input: { list_id, items: [{ id, name: 'Grötris', amount: 2, unit: 'kg' }] },
        },
        { operation: 'update_item', input: { list_id, item_id: id, name: 'Havredryck' } },
        {
          operation: 'add_items',
          input: { list_id, items: [{ id: newId(), name: 'Grötris', amount: 1, unit: 'kg' }] },
        },
      ]
    },
  ],
  [
    'an item gets the name of a thing in the pantry',
    ({ house: { list_id } }) => {
      const id = newId()

      return [
        { operation: 'add_items', input: { list_id, items: [{ id, name: 'Havredryck' }] } },
        { operation: 'update_item', input: { list_id, item_id: id, name: 'grötris' } },
      ]
    },
  ],
  [
    'a thing comes to the pantry with another name for what is on the list',
    ({ house: { list_id, household_id } }) => [
      {
        operation: 'add_items',
        input: { list_id, items: [{ id: newId(), name: 'Linser', amount: 3, unit: 'kg' }] },
      },
      {
        operation: 'add_things',
        input: { household_id, things: [{ id: newId(), name: 'Linser', other_names: ['röda linser'] }] },
      },
      {
        operation: 'add_items',
        input: { list_id, items: [{ id: newId(), name: 'röda linser', amount: 1, unit: 'kg' }] },
      },
    ],
  ],
  [
    'two things have the same other name',
    ({ house: { list_id, household_id } }) => [
      {
        operation: 'add_things',
        input: {
          household_id,
          things: [
            { id: 'b'.repeat(32), name: 'Basmatiris', other_names: ['ris'] },
            { id: 'a'.repeat(32), name: 'Jasminris', other_names: ['ris'] },
          ],
        },
      },
      { operation: 'add_items', input: { list_id, items: [{ id: newId(), name: 'Jasminris' }] } },
      { operation: 'add_items', input: { list_id, items: [{ id: newId(), name: 'ris' }] } },
    ],
  ],
])('shows the same list before and after sending when %s', async (_, making) => {
  const two = await startTwo()
  const { elin, house } = two
  elin.state.is_online = false
  for (const made of making(two)) {
    house.pass(1)
    await elin.make(made)
  }
  const before = shownItems(two)
  elin.state.is_online = true
  await elin.catchUp()

  expect(before.length).toBeGreaterThan(0)
  expect(elin.store.now().waiting).toEqual([])
  expect(shownItems(two)).toEqual(before)
})

it('keeps what is done to new things that are put away before their new section has been sent', async () => {
  const two = await startTwo()
  const { house, elin, larder } = two
  const { list_id } = house
  elin.state.is_online = false
  house.pass(1)
  const flour = await buy(two, 'Mandelmjöl', 500, 'g')
  await buy(two, 'Diskmedel', 1, 'flaska')
  await elin.make({ operation: 'update_item', input: { list_id, item_id: flour, section_name: 'Bakning' } })
  const pantry = elin.pantry()
  if (pantry === undefined) throw new Error('There is no pantry')
  const rows = (elin.shown(list_id)?.items ?? []).map((item) => ({
    item,
    place: larder,
    quantities: item.total,
  }))
  await elin.make(...puttingAway(pantry, list_id, rows, newId))
  const thing_id = elin.thing('Diskmedel')?.id ?? ''
  await elin.make({ operation: 'add_comment', input: { id: newId(), thing_id, text: 'Under diskbänken' } })
  elin.state.is_online = true
  house.pass(1)
  await elin.catchUp()

  expect(elin.store.now().waiting).toEqual([])
  expect(elin.thing('Diskmedel')?.comments.map(({ text }) => text)).toEqual(['Under diskbänken'])
  expect(elin.thing('Mandelmjöl')?.stock.map(({ amounts }) => amounts)).toEqual([
    [{ amount: 500, unit: 'g' }],
  ])
})

it('keeps what was chosen right after an amount, also within the same millisecond', async () => {
  const { house, elin, thing_id, larder } = await startTwo()
  house.pass(1)
  elin.state.is_online = false
  const count = (counted: { level: 'some'; amount: number; unit: string } | { level: 'out' }): Making => ({
    operation: 'set_stock',
    input: { thing_id, place_id: larder, ...counted },
  })
  await elin.make(count({ level: 'some', amount: 200, unit: 'g' }))
  await elin.make(count({ level: 'out' }))
  await elin.make(count({ level: 'some', amount: 100, unit: 'g' }))
  await elin.make(count({ level: 'out' }))
  const levels = () => elin.thing('Grötris')?.stock.map(({ level }) => level)

  expect(levels()).toEqual(['out'])
  house.pass(1)
  elin.state.is_online = true
  await elin.catchUp()
  expect(levels()).toEqual(['out'])
})
