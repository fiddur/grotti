import { expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { openHome } from '../testing/home.ts'
import { makeApp } from '../testing/people.ts'

const litres = (amount: number) => ({ amount, unit: 'l' })

const later = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString()

type Name = 'Mjölk' | 'Milk'

const openNeeds = async (at_home?: number) => {
  const home = openHome()
  const { ask, deps, elin, maja, list_id, add, have, itemCalled } = home
  const app = makeApp(deps, elin, {
    rights: ['lists:write', 'pantry:write'],
    lists: 'every',
    households: 'every',
  })
  const need = async (mjolk: number, milk: number) =>
    ask(app, 'replace_needs', {
      list_id,
      needs: [
        { key: 'a', name: 'Mjölk', ...litres(mjolk) },
        { key: 'b', name: 'Milk', ...litres(milk) },
      ],
    })
  if (at_home !== undefined) await have({ name: 'Milk', stock: [litres(at_home)] })
  await add({ name: 'Mjölk', ...litres(5) }, { name: 'Milk', ...litres(1) })
  await need(2, 3)
  const ids = { Mjölk: (await itemCalled('Mjölk')).id, Milk: (await itemCalled('Milk')).id }
  const { seen } = await ask(maja, 'get_list', { list_id })
  const late = (minutes: number) => ({ change: { id: crypto.randomUUID(), made_at: later(minutes), seen } })
  const on = (name: Name, minutes: number) => ({ list_id, item_id: ids[name], ...late(minutes) })
  const buy = async (who: Someone, name: Name, minutes: number) => {
    await ask(who, 'tick_item', on(name, minutes))
    await ask(who, 'clear_ticked', { list_id, item_ids: [ids[name]], ...late(minutes + 0.5) })
  }

  return { ...home, ids, need, late, on, buy }
}

type OpenNeeds = Awaited<ReturnType<typeof openNeeds>>

it.each<[string, string[], (list: OpenNeeds) => Promise<unknown>]>([
  [
    'an app needs more of the other before somebody writes how much of the one',
    ['Mjölk 15 l'],
    async ({ ask, maja, need, on }) => {
      await need(2, 10)
      await ask(maja, 'set_item_amount', { ...on('Mjölk', 1), ...litres(4) })
    },
  ],
  [
    'an app needs less of the other before somebody writes how much of the one',
    ['Mjölk 6 l'],
    async ({ ask, maja, need, on }) => {
      await need(2, 1)
      await ask(maja, 'set_item_amount', { ...on('Mjölk', 1), ...litres(4) })
    },
  ],
  [
    'an app needs more of what was ticked, and somebody ticks the other',
    ['Mjölk 19 l'],
    async ({ ask, maja, nils, need, on }) => {
      await ask(nils, 'tick_item', on('Mjölk', 1))
      await need(10, 3)
      await ask(maja, 'tick_item', on('Milk', 2))
    },
  ],
  [
    'an app needs more of what was bought, and somebody buys the other',
    ['Mjölk 8 l'],
    async ({ buy, maja, nils, need }) => {
      await buy(nils, 'Mjölk', 1)
      await need(10, 3)
      await buy(maja, 'Milk', 2)
    },
  ],
  [
    'an app needs more of what was bought, and somebody removes the other',
    ['Mjölk 8 l'],
    async ({ ask, buy, maja, nils, need, on }) => {
      await buy(nils, 'Mjölk', 1)
      await need(10, 3)
      await ask(maja, 'remove_item', on('Milk', 2))
    },
  ],
  [
    'what was removed comes back',
    ['Mjölk 11 l'],
    async ({ ask, ids, late, maja, on }) => {
      await ask(maja, 'remove_item', on('Milk', 1))
      await ask(maja, 'add_comment', { item_id: ids.Milk, text: 'x', ...late(2) })
    },
  ],
  [
    'what was removed comes back after somebody wrote how much of the other',
    ['Mjölk 8 l'],
    async ({ ask, ids, late, maja, on }) => {
      await ask(maja, 'remove_item', on('Milk', 1))
      await ask(maja, 'set_item_amount', { ...on('Mjölk', 2), ...litres(4) })
      await ask(maja, 'add_comment', { item_id: ids.Milk, text: 'x', ...late(3) })
    },
  ],
  [
    'both were bought and one comes back',
    ['Mjölk 4 l'],
    async ({ ask, buy, ids, late, maja }) => {
      await buy(maja, 'Mjölk', 1)
      await buy(maja, 'Milk', 2)
      await ask(maja, 'add_comment', { item_id: ids.Milk, text: 'x', ...late(3) })
    },
  ],
])('counts what an app needs of each of two rows made one when %s', async (_, left, change) => {
  const list = await openNeeds()
  await list.merge(['Mjölk', 'Milk'])
  await change(list)

  expect((await list.shown()).map((one) => one.replace('x ', ''))).toEqual(left)
})

it('counts what is at home now, not what was there when they were made one', async () => {
  const { ask, elin, maja, on, merge, shown, thingCalled } = await openNeeds(2)
  await merge(['Mjölk', 'Milk'])
  await ask(elin, 'use_up', { thing_id: (await thingCalled('Milk')).id, place_id: null })
  await ask(maja, 'set_item_amount', { ...on('Mjölk', 1), ...litres(4) })

  expect(await shown()).toEqual(['Mjölk 8 l'])
})
