import type { Author, Stock } from '@grotti/shared'

import { expect, it } from 'vitest'

import { newId } from '../copy/new-id.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { countInput, readAmounts, thingNamed } from './amounts.ts'
import { namesAfter } from './names.ts'
import { NOT_KEPT, puttingAway, whereItGoes } from './putting.ts'
import { inTotal, lastDoneTo } from './words.ts'

const open = async () => {
  const house = openTimedHouse()
  const { household_id, list_id } = house
  const add = async (name: string) =>
    (await house.ask(house.elin, 'add_place', { household_id, name })).places.find(
      (place) => place.name === name,
    )?.id ?? ''
  const larder = await add('Skafferiet')
  const fridge = await add('Kylskåpet')
  const { sections } = await house.ask(house.elin, 'set_store_order', {
    household_id,
    sections: [{ name: 'Mejeri' }],
  })
  const cold = sections[0]?.id ?? ''
  const elin = openBrowser(house, house.elin)
  await elin.make({
    operation: 'add_things',
    input: {
      household_id,
      things: [
        { id: newId(), name: 'Grötris', other_names: ['rundkornigt ris'], stock: [{ place_id: larder }] },
        {
          id: newId(),
          name: 'Mjölk',
          section_id: cold,
          stock: [{ place_id: fridge, amount: 3, unit: 'dl' }],
        },
      ],
    },
  })
  await elin.catchUp()
  const pantry = () => {
    const found = elin.pantry()
    if (found === undefined) throw new Error('No pantry')

    return found
  }
  const buy = async (name: string, section_id?: string) => {
    const id = newId()
    await elin.make({
      operation: 'add_items',
      input: { list_id, items: [{ id, name, ...(section_id === undefined ? {} : { section_id }) }] },
    })
    await elin.make({ operation: 'tick_item', input: { list_id, item_id: id } })
    const item = elin.item(name)
    if (item === undefined) throw new Error(`No ${name}`)

    return item
  }

  const soap = await buy('Diskmedel')
  await elin.make({
    operation: 'put_away',
    input: { list_id, items: [{ item_id: soap.id, skip_pantry: true }] },
  })
  await elin.catchUp()

  return { house, elin, pantry, buy, larder, fridge, cold, list_id }
}

it('puts a thing where it is, a new one with others of its section, and the rest in the first place', async () => {
  const { pantry, buy, larder, fridge, cold } = await open()

  expect(whereItGoes(pantry())(await buy('Mjölk'))).toBe(fridge)
  expect(whereItGoes(pantry())(await buy('rundkornigt ris'))).toBe(larder)
  expect(whereItGoes(pantry())(await buy('Fil', cold))).toBe(fridge)
  expect(whereItGoes(pantry())(await buy('Linser'))).toBe(larder)
  expect(whereItGoes(pantry())(await buy('Diskmedel'))).toBe(NOT_KEPT)
})

it('makes new things first, so that they can be changed before anything is sent', async () => {
  const { house, elin, pantry, buy, larder, list_id } = await open()
  const lentils = await buy('Linser')
  const soap = await buy('Diskmedel')
  elin.state.is_online = false
  const quantities = [
    { amount: 500, unit: 'g' },
    { amount: 2, unit: 'burk' },
  ]
  await elin.make(
    ...puttingAway(
      pantry(),
      list_id,
      [
        { item: lentils, place: larder, quantities },
        { item: soap, place: NOT_KEPT, quantities: [] },
      ],
      newId,
    ),
  )
  const thing_id = elin.thing('Linser')?.id ?? ''
  await elin.make({ operation: 'add_comment', input: { thing_id, id: newId(), text: 'Till soppan' } })
  elin.state.is_online = true
  house.pass(1)
  const { contact } = await elin.catchUp()

  expect(contact).toBe('good')
  expect(elin.store.now().waiting).toEqual([])
  expect(elin.thing('Linser')).toMatchObject({
    id: thing_id,
    usual_place_id: larder,
    stock: [{ place_id: larder, amounts: quantities }],
    comments: [{ text: 'Till soppan' }],
  })
  expect(elin.thing('Diskmedel')).toMatchObject({ skips_pantry: true, stock: [] })
})

it('reads one amount or several with plus between, and nothing else', () => {
  expect(readAmounts('500 g')).toEqual([{ amount: 500, unit: 'g' }])
  expect(readAmounts('500 g + 2 burkar')).toEqual([
    { amount: 500, unit: 'g' },
    { amount: 2, unit: 'burk' },
  ])
  expect(readAmounts(' ')).toEqual([])
  expect(readAmounts('500 g +')).toBeUndefined()
  expect(readAmounts('lite')).toBeUndefined()
})

it('counts nothing as out, and no amount as some', () => {
  expect(countInput({ amount: 0, unit: 'g' })).toEqual({ level: 'out' })
  expect(countInput(null)).toEqual({ level: 'some' })
  expect(countInput({ amount: 2, unit: null })).toEqual({ level: 'some', amount: 2 })
})

it('finds a thing by any of its names', async () => {
  const { pantry } = await open()
  const { things } = pantry()

  expect(thingNamed(things, 'RUNDKORNIGT  ris')?.name).toBe('Grötris')
  expect(thingNamed(things, 'ris')).toBeUndefined()
  expect(thingNamed(things, ' ')).toBeUndefined()
})

const author = (name: string): Author => ({ id: name, name, kind: 'person', account_id: name, through: null })

const stock = (change: Partial<Stock>): Stock => ({
  place_id: null,
  level: 'some',
  amounts: [],
  counted_amount: null,
  counted_unit: null,
  counted_level: 'some',
  counted_by: author('Elin'),
  counted_at: '2026-12-27T10:00:00.000Z',
  added: [],
  used_up: null,
  spot: '',
  spot_at: null,
  ...change,
})

const added = (at: string, amount: number | null) => ({ id: at, by: author('Olle'), at, amount, unit: 'g' })

it('tells who did something in a place last, but not who took some to another place', () => {
  expect(lastDoneTo(stock({}))).toMatchObject({ how: 'counted', by: { name: 'Elin' } })
  expect(lastDoneTo(stock({ added: [added('2026-12-27T11:00:00.000Z', 500)] }))).toMatchObject({
    how: 'put_away',
    by: { name: 'Olle' },
  })
  expect(lastDoneTo(stock({ added: [added('2026-12-27T11:00:00.000Z', -500)] }))).toMatchObject({
    how: 'counted',
  })
  expect(lastDoneTo(stock({ added: [added('2026-12-27T09:00:00.000Z', 500)] }))).toMatchObject({
    how: 'counted',
  })
  expect(
    lastDoneTo(
      stock({
        used_up: {
          seq: 1,
          seen: 1,
          by: author('Maja'),
          at: '2026-12-27T12:00:00.000Z',
          did: 'used_up',
          place_id: null,
        },
      }),
    ),
  ).toMatchObject({ how: 'used_up', by: { name: 'Maja' } })
  expect(lastDoneTo(stock({ counted_by: null, counted_at: null }))).toBeUndefined()
  expect(lastDoneTo(stock({ counted_level: 'not_counted' }))).toBeUndefined()
})

it('says plenty in total when there is plenty somewhere, and out only when it was there', () => {
  const all = (stocks: Stock[]) => inTotal({ grams_per_dl: null, stock: stocks })

  expect(all([])).toEqual({ level: 'not_counted', amounts: [] })
  expect(all([stock({ level: 'out' })])).toEqual({ level: 'out', amounts: [] })
  expect(all([stock({ level: 'plenty' }), stock({ amounts: [{ amount: 1, unit: 'kg' }] })])).toEqual({
    level: 'plenty',
    amounts: [],
  })
  expect(
    all([
      stock({ amounts: [{ amount: 1, unit: 'kg' }] }),
      stock({ amounts: [{ amount: 500, unit: 'g' }] }),
      stock({ level: 'out', amounts: [{ amount: 9, unit: 'kg' }] }),
    ]).amounts,
  ).toHaveLength(1)
})

it('changes only the names that somebody took away or wrote, and keeps what others wrote meanwhile', () => {
  expect(namesAfter(['kanel', 'hel kanel'], 'kanel', 'kanel, kanelstång')).toEqual([
    'kanel',
    'hel kanel',
    'kanelstång',
  ])
  expect(namesAfter(['kanel', 'hel kanel'], 'kanel', '')).toEqual(['hel kanel'])
  expect(namesAfter(['tomater, krossade'], 'tomater, krossade', 'tomater, krossade, passata')).toEqual([
    'tomater, krossade',
    'passata',
  ])
  expect(namesAfter(['tomater, krossade', 'passata'], 'tomater, krossade, passata', 'passata')).toEqual([
    'passata',
  ])
  expect(namesAfter(['tomater, krossade'], 'tomater, krossade', 'tomater')).toEqual(['tomater'])
  expect(namesAfter([], 'kanel, kanelstång', 'kanel')).toEqual([])
  expect(namesAfter(['passata'], '', 'Passata')).toEqual(['passata'])
})
