import { describe, expect, it } from 'vitest'

import type { ShownPantry } from './copy/shown.ts'

import { makeApp } from '../../backend/src/testing/people.ts'
import { isWaiting } from './copy/shown.ts'
import { alike, canRemember, leftOfBoth } from './merging.ts'
import { openBrowser, openTimedHouse } from './testing/browsers.ts'

const named = (name: string, section_id: string | null = null, other_names: string[] = []) => ({
  id: name,
  name,
  section_id,
  other_names,
})
const namesOf = (all: { name: string }[]) => all.map(({ name }) => name)

describe('what a row can be merged with', () => {
  it('starts with the names that have most in common', () => {
    const all = [named('Bröd'), named('Mjöl'), named('Mellanmjölk'), named('Mjölk'), named('Ägg')]

    expect(namesOf(alike(all, named('Mjölk'), ''))).toEqual(['Mellanmjölk', 'Mjöl', 'Bröd', 'Ägg'])
  })

  it('counts other names too', () => {
    const all = [named('Bröd'), named('Sockerärtor', null, ['Sugarsnaps'])]

    expect(namesOf(alike(all, named('Sugar snaps'), ''))).toEqual(['Sockerärtor', 'Bröd'])
  })

  it('takes two letters in common for chance, and the same section goes before', () => {
    const all = [named('Bröd', 'bread'), named('Ris', 'dry'), named('Broccoli', 'greens')]

    expect(namesOf(alike(all, named('Brysselkål', 'greens'), ''))).toEqual(['Broccoli', 'Bröd', 'Ris'])
  })

  it('is found by any part of any name', () => {
    const all = [named('Vispgrädde'), named('Kokosmjölk', null, ['Coconut milk']), named('Bröd')]

    expect(namesOf(alike(all, named('Grädde'), 'GRÄD'))).toEqual(['Vispgrädde'])
    expect(namesOf(alike(all, named('Grädde'), 'nut'))).toEqual(['Kokosmjölk'])
    expect(alike(all, named('Grädde'), 'ost')).toEqual([])
  })
})

const litres = (amount: number) => ({ amount, unit: 'l' })

const openTwo = async () => {
  const house = openTimedHouse()
  const { ask, deps, elin, household_id, list_id } = house
  const rights = ['lists:write' as const, 'pantry:write' as const]
  const app = makeApp(deps, elin, { rights, lists: 'every', households: 'every' })
  await ask(elin, 'add_things', {
    household_id,
    things: [
      { name: 'Mjölk', stock: [litres(1)] },
      { name: 'Milk', stock: [litres(2)] },
    ],
  })
  await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk', ...litres(5) }] })
  await ask(app, 'replace_needs', { list_id, needs: [{ key: 'a', name: 'Milk', ...litres(10) }] })
  const browser = openBrowser(house, elin)
  await browser.catchUp()
  const itemCalled = (name: string) => {
    const item = browser.item(name)
    if (item === undefined) throw new Error(`There is no ${name}`)

    return item
  }

  return { house, browser, pantry: browser.pantry(), milk: itemCalled('Milk'), mjolk: itemCalled('Mjölk') }
}

describe('what two rows become', () => {
  it('says what the server makes of them, whichever name stays and whether it is remembered', async () => {
    for (const [keeps, remembers] of [
      ['Mjölk', true],
      ['Mjölk', false],
      ['Milk', true],
      ['Milk', false],
    ] as const) {
      const { house, pantry, milk, mjolk } = await openTwo()
      const { ask, elin, list_id } = house
      const [kept, gone] = keeps === 'Mjölk' ? [mjolk, milk] : [milk, mjolk]
      const promised = leftOfBoth(pantry, { kept, gone, remembers })
      const input = { list_id, item_id: kept.id, other_id: gone.id, in_pantry_too: remembers }
      await ask(elin, 'merge_items', input)
      const [item] = (await ask(elin, 'get_list', { list_id })).items

      expect({ keeps, remembers, promised }).toEqual({ keeps, remembers, promised: item?.to_buy })
    }
  })

  it('does not guess when an app needs one of them and nobody here sees the pantry', async () => {
    const { milk, mjolk } = await openTwo()

    expect(leftOfBoth(undefined, { kept: mjolk, gone: milk, remembers: false })).toEqual([])
    expect(leftOfBoth(undefined, { kept: mjolk, gone: mjolk, remembers: false })).toEqual([litres(10)])
  })

  it('can be remembered when they are not the same in the pantry', async () => {
    const { pantry, milk, mjolk } = await openTwo()
    const nothing: ShownPantry | undefined = undefined

    expect(canRemember(pantry, milk, mjolk)).toBe(true)
    expect(canRemember(pantry, milk, milk)).toBe(false)
    expect(canRemember(nothing, milk, mjolk)).toBe(false)
  })
})

it('waits with a merge while something about one of them has not been sent', async () => {
  const { house, browser, milk, mjolk } = await openTwo()
  const { list_id } = house
  const waits = () => [milk, mjolk].map(({ id }) => isWaiting(browser.store.now(), [id]))
  browser.state.is_online = false
  await browser.make({ operation: 'set_item_amount', input: { list_id, item_id: milk.id, ...litres(3) } })
  await browser.catchUp()
  expect(waits()).toEqual([true, false])

  browser.state.is_online = true
  await browser.catchUp()
  expect(waits()).toEqual([false, false])
})
