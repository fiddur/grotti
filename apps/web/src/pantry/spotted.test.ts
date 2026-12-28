import { isThere } from '@grotti/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { newId } from '../copy/new-id.ts'
import { shownIn } from '../copy/shown.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { NOWHERE, puttingAway } from './putting.ts'
import { byWhere, isInRoom, roomsOf } from './sorting.ts'
import { bySpot, heldIn, onlyThese, spotsNamed, spotToWrite } from './spotted.ts'
import { isJustAdded, keepListFor, listFor, listsFor } from './to-list.ts'
import { inTotal, stockHere } from './words.ts'

const open = async () => {
  const house = openTimedHouse()
  const { household_id } = house
  const add = async (name: string, room: string) =>
    (await house.ask(house.elin, 'add_place', { household_id, name, room })).places.find(
      (place) => place.name === name,
    )?.id ?? ''
  const boxes = await add('Lådorna', 'Källaren')
  const shelf = await add('Hyllan', 'Källaren')
  const fridge = await add('Kylen', 'Köket')
  const elin = openBrowser(house, house.elin)
  const put = (name: string, place_id: string, spot?: string) => ({
    id: newId(),
    name,
    stock: [{ place_id, ...(spot === undefined ? {} : { spot }) }],
  })
  await elin.make({
    operation: 'add_things',
    input: {
      household_id,
      things: [
        put('Bovete', boxes, 'B'),
        put('Dinkel', boxes, 'J10'),
        put('Havre', boxes, 'J2'),
        put('Linser', boxes, 'a'),
        put('Lök', shelf),
        put('Mjölk', fridge),
        put('Ris', boxes, 'A, B'),
        put('Salt', boxes),
        { id: newId(), name: 'Tomater', stock: [] },
      ],
    },
  })
  await elin.catchUp()
  const pantry = () => {
    const found = elin.pantry()
    if (found === undefined) throw new Error('No pantry')

    return found
  }
  const thing = (name: string) => {
    const found = elin.thing(name)
    if (found === undefined) throw new Error(`No ${name}`)

    return found
  }

  return { house, elin, pantry, thing, boxes, shelf, fridge }
}

const namesOf = (all: readonly { name: string }[]) => all.map(({ name }) => name)

describe('where in a place things are', () => {
  it('groups what is in a place, with what has no spot first and a thing in two spots in both', async () => {
    const { pantry, boxes, fridge } = await open()
    const groupsIn = (place_id: string) => {
      const { things } = pantry()

      return bySpot(
        things,
        place_id,
        heldIn(things, place_id, () => true),
      ).map(({ spot, held }) => [spot, ...namesOf(held.map(({ thing }) => thing))])
    }

    expect(groupsIn(boxes)).toEqual([
      ['', 'Salt'],
      ['a', 'Linser', 'Ris'],
      ['B', 'Bovete', 'Ris'],
      ['J2', 'Havre'],
      ['J10', 'Dinkel'],
    ])
    expect(groupsIn(fridge)).toEqual([['', 'Mjölk']])
  })

  it('is found by its name, alone or after the name of the place', async () => {
    const { pantry, boxes } = await open()

    expect(spotsNamed(pantry(), 'j10')).toEqual([{ place_id: boxes, spots: ['J10'] }])
    expect(spotsNamed(pantry(), 'lådorna b')).toEqual([{ place_id: boxes, spots: ['B'] }])
    expect(spotsNamed(pantry(), 'kylen b')).toEqual([])
  })

  it('sorts by place and then by spot, within the room that is chosen', async () => {
    const { pantry } = await open()
    const { things } = pantry()
    const inCellar = things.filter((one) => isInRoom(one, pantry(), 'Källaren'))

    expect(roomsOf(pantry())).toEqual(['Källaren', 'Köket'])
    expect(namesOf(byWhere(things, pantry(), undefined))).toEqual([
      'Salt',
      'Linser',
      'Ris',
      'Bovete',
      'Havre',
      'Dinkel',
      'Lök',
      'Mjölk',
      'Tomater',
    ])
    expect(namesOf(inCellar)).not.toContain('Mjölk')
    expect(namesOf(byWhere(inCellar, pantry(), 'Källaren')).at(-1)).toBe('Lök')
  })

  it('changes without a connection, and the amount that another counted meanwhile stays', async () => {
    const { house, elin, thing, boxes } = await open()
    const { id: thing_id } = thing('Bovete')
    elin.state.is_online = false
    house.pass(1)
    await house.ask(house.maja, 'set_stock', {
      thing_id,
      place_id: boxes,
      level: 'some',
      amount: 2,
      unit: 'kg',
    })
    house.pass(1)
    await elin.make({ operation: 'set_stock', input: { thing_id, place_id: boxes, spot: 'C' } })

    expect(thing('Bovete').stock).toMatchObject([{ spot: 'C', level: 'some', amounts: [] }])

    elin.state.is_online = true
    await elin.catchUp()

    expect(elin.store.now().waiting).toEqual([])
    expect(thing('Bovete').stock).toMatchObject([{ spot: 'C', amounts: [{ amount: 2, unit: 'kg' }] }])
  })

  it('moves to a spot at once, and stays there when it has been sent', async () => {
    const { elin, thing, boxes, shelf } = await open()
    await elin.make({
      operation: 'move_stock',
      input: { thing_id: thing('Bovete').id, from_place_id: boxes, to_place_id: shelf, spot: 'Längst in' },
    })
    const there = () => thing('Bovete').stock.find(({ place_id }) => place_id === shelf)

    expect(there()).toMatchObject({ level: 'some', spot: 'Längst in' })

    await elin.catchUp()

    expect(there()).toMatchObject({ level: 'some', spot: 'Längst in' })
  })

  it('is only written when counting if the thing was not known to be there', async () => {
    const { house, elin, pantry, thing, boxes } = await open()
    house.pass(1)
    const writtenIn = (name: string, seen_in: string) =>
      spotToWrite(pantry().things, boxes, thing(name).stock[0]?.spot ?? '', seen_in)

    expect(writtenIn('Ris', 'A')).toEqual({})
    expect(writtenIn('Ris', 'b')).toEqual({})
    expect(writtenIn('Ris', 'J2')).toEqual({ spot: 'J2' })
    expect(writtenIn('Salt', 'A')).toEqual({ spot: 'A' })
    expect(writtenIn('Bovete', '')).toEqual({})

    await elin.make({
      operation: 'add_things',
      input: {
        household_id: pantry().household_id,
        things: [
          {
            id: newId(),
            name: 'Ris',
            stock: [{ place_id: boxes, amount: 2, unit: 'kg', ...writtenIn('Ris', 'A') }],
          },
        ],
      },
    })
    const rice = { spot: 'A, B', amounts: [{ amount: 2, unit: 'kg' }] }

    expect(thing('Ris').stock).toMatchObject([rice])

    await elin.catchUp()

    expect(thing('Ris').stock).toMatchObject([rice])
  })

  it('is told about when it is looked for, although nothing is there', async () => {
    const { elin, pantry, thing, boxes } = await open()
    await elin.make({
      operation: 'set_stock',
      input: { thing_id: thing('Dinkel').id, place_id: boxes, level: 'out' },
    })
    const { things } = pantry()
    const [found] = spotsNamed(pantry(), 'lådorna j10')
    const groups = bySpot(things, boxes, heldIn(things, boxes, isThere))

    expect(found).toEqual({ place_id: boxes, spots: ['J10'] })
    expect(onlyThese(groups, ['J2', 'J10'])).toMatchObject([
      { spot: 'J2', held: [{ thing: { name: 'Havre' } }] },
      { spot: 'J10', held: [] },
    ])
  })

  it('is there without being counted when only the spot is known', async () => {
    const { elin, pantry, thing, shelf } = await open()
    await elin.make({
      operation: 'set_stock',
      input: { thing_id: thing('Tomater').id, place_id: shelf, spot: 'Överst' },
    })

    expect(stockHere(thing('Tomater'), pantry())).toMatchObject([{ level: 'not_counted', spot: 'Överst' }])
    expect(inTotal(thing('Tomater'))).toEqual({ level: 'not_counted', amounts: [] })
  })

  it('goes along when the shopping is put away, only when it was chosen', async () => {
    const { house, elin, pantry, thing, boxes } = await open()
    const { list_id } = house
    const items = await Promise.all(
      ['Bovete', 'Dinkel', 'Vete'].map(async (name) => {
        const id = newId()
        await elin.make({ operation: 'add_items', input: { list_id, items: [{ id, name }] } })
        await elin.make({ operation: 'tick_item', input: { list_id, item_id: id } })

        return id
      }),
    )
    const rows = items.map((id, at) => {
      const item = elin.shown(list_id)?.items.find((one) => one.id === id)
      if (item === undefined) throw new Error('No item')

      return { item, place: boxes, spot: [undefined, 'D', 'E'][at], quantities: [{ amount: 1, unit: 'kg' }] }
    })
    await elin.make(...puttingAway(pantry(), list_id, rows, newId))
    const spots = () => ['Bovete', 'Dinkel', 'Vete'].map((name) => thing(name).stock[0]?.spot)

    expect(spots()).toEqual(['B', 'D', 'E'])

    await elin.catchUp()

    expect(spots()).toEqual(['B', 'D', 'E'])
  })

  it('is not sent for what goes in the pantry without a place', async () => {
    const { house, elin, pantry } = await open()
    const { list_id } = house
    await elin.make({ operation: 'add_items', input: { list_id, items: [{ id: newId(), name: 'Bovete' }] } })
    const item = elin.item('Bovete')
    if (item === undefined) throw new Error('No item')

    expect(
      puttingAway(pantry(), list_id, [{ item, place: NOWHERE, spot: 'D', quantities: [] }], newId),
    ).toEqual([{ operation: 'put_away', input: { list_id, items: [{ item_id: item.id }] } }])
  })
})

describe('the list that things are added to from the pantry', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    })

    return () => vi.unstubAllGlobals()
  })

  it('is the first by name until one is chosen, and again when that one is gone', async () => {
    const { house, elin } = await open()
    const { household_id } = house
    await house.ask(house.elin, 'create_list', { name: 'Apoteket', household_id })
    await house.ask(house.elin, 'create_list', { name: 'Min egen', household_id: null })
    await elin.catchUp()
    const lists = listsFor(shownIn(elin.store.now()), household_id)
    const [first, second] = lists

    expect(lists).toHaveLength(2)
    expect(first?.name).toBe('Apoteket')
    expect(listFor(lists, household_id)).toBe(first)

    keepListFor(household_id, second?.id ?? '')

    expect(listFor(lists, household_id)).toBe(second)
    expect(listFor(lists, 'another household')).toBe(first)
    expect(listFor(lists.slice(0, 1), household_id)).toBe(first)
    expect(listFor([], household_id)).toBeUndefined()
  })

  it('can be taken back only while the item is as it was added', async () => {
    const { house, elin, thing } = await open()
    const { list_id } = house
    const id = newId()
    const added = new Set([id])
    const { id: thing_id, name } = thing('Bovete')
    await elin.make({ operation: 'add_items', input: { list_id, items: [{ id, name, thing_id }] } })
    const now = () => {
      const item = elin.item('Bovete')
      if (item === undefined) throw new Error('No item')

      return item
    }

    expect(isJustAdded(added, now())).toBe(true)
    expect(isJustAdded(new Set(), now())).toBe(false)

    await elin.make({ operation: 'add_comment', input: { item_id: id, id: newId(), text: 'Det grova' } })

    expect(isJustAdded(added, now())).toBe(false)
  })

  it('cannot be taken back when somebody else has written something about it', async () => {
    const { house, elin, thing } = await open()
    const { list_id } = house
    const add = async () => {
      const id = newId()
      const { id: thing_id, name } = thing('Bovete')
      await elin.make({ operation: 'add_items', input: { list_id, items: [{ id, name, thing_id }] } })
      await elin.catchUp()

      return id
    }
    const canUndo = async (id: string) => {
      await elin.catchUp()
      const item = elin.shown(list_id)?.items.find((one) => one.id === id)
      if (item === undefined) throw new Error('No item')

      return isJustAdded(new Set([id]), item)
    }
    const undo = async (item_id: string) => {
      await elin.make({ operation: 'remove_item', input: { list_id, item_id } })
      await elin.catchUp()
    }

    const first = await add()

    expect(await canUndo(first)).toBe(true)

    await house.ask(house.maja, 'set_item_amount', { list_id, item_id: first, amount: 6, unit: 'l' })

    expect(await canUndo(first)).toBe(false)

    await undo(first)
    const second = await add()
    await house.ask(house.maja, 'update_item', { list_id, item_id: second, name: 'Bovetemjöl' })

    expect(await canUndo(second)).toBe(false)

    await undo(second)
    const third = await add()
    const section_id = elin.shown(list_id)?.sections[0]?.id ?? ''
    await house.ask(house.maja, 'update_item', { list_id, item_id: third, section_id })

    expect(await canUndo(third)).toBe(false)
  })
})
