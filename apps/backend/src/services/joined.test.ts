import type { InputOf, Item, NewThing, Right } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { only, openHome } from '../testing/home.ts'
import { makeApp } from '../testing/people.ts'
import { prune } from './prune.ts'

const litres = (amount: number) => ({ amount, unit: 'l' })

const later = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString()

const openList = async (mjolk = 5, milk = 1) => {
  const home = openHome()
  const { ask, add, maja, list_id, itemCalled } = home
  await add({ name: 'Mjölk', ...litres(mjolk) }, { name: 'Milk', ...litres(milk) })
  const ids = { Mjölk: (await itemCalled('Mjölk')).id, Milk: (await itemCalled('Milk')).id }
  const before = await ask(maja, 'get_list', { list_id })
  const late = (made_at = new Date().toISOString(), seen = before.seen) => ({
    change: { id: crypto.randomUUID(), made_at, seen },
  })
  const on = (name: keyof typeof ids) => ({ list_id, item_id: ids[name] })

  return { ...home, ids, late, on }
}

type OpenList = Awaited<ReturnType<typeof openList>>

describe('a change to one of two rows that have been made one meanwhile', () => {
  it.each<[string, string[], (list: OpenList) => Promise<unknown>]>([
    [
      'writes how much of the other',
      ['Mjölk 8 l'],
      async ({ ask, maja, on, late }) =>
        ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late() }),
    ],
    [
      'writes how much of the one that is left',
      ['Mjölk 3 l'],
      async ({ ask, maja, on, late }) =>
        ask(maja, 'set_item_amount', { ...on('Mjölk'), ...litres(2), ...late() }),
    ],
    [
      'writes how much twice',
      ['Mjölk 9 l'],
      async ({ ask, maja, on, late }) => {
        await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late() })
        await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(4), ...late(later(1)) })
      },
    ],
    [
      'removes the other',
      ['Mjölk 5 l'],
      async ({ ask, maja, on, late }) => ask(maja, 'remove_item', { ...on('Milk'), ...late() }),
    ],
    [
      'removes the one that is left',
      ['Mjölk 1 l'],
      async ({ ask, maja, on, late }) => ask(maja, 'remove_item', { ...on('Mjölk'), ...late() }),
    ],
    [
      'removes both',
      [],
      async ({ ask, maja, on, late }) => {
        await ask(maja, 'remove_item', { ...on('Mjölk'), ...late() })
        await ask(maja, 'remove_item', { ...on('Milk'), ...late() })
      },
    ],
    [
      'adds more of the one that is left and then removes it',
      ['Mjölk 1 l'],
      async ({ ask, maja, list_id, on, late }) => {
        await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk', ...litres(2) }], ...late() })
        await ask(maja, 'remove_item', { ...on('Mjölk'), ...late(later(1)) })
      },
    ],
    [
      'adds more of the one that is left',
      ['Mjölk 8 l'],
      async ({ ask, maja, list_id, late }) =>
        ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk', ...litres(2) }], ...late() }),
    ],
    [
      'removes the other and then regrets it',
      ['Mjölk 6 l'],
      async ({ ask, maja, ids, on, late }) => {
        await ask(maja, 'remove_item', { ...on('Milk'), ...late() })
        await ask(maja, 'resolve_kept', { item_id: ids.Milk, keep: true, ...late(later(1)) })
      },
    ],
    [
      'ticks one',
      ['Mjölk 6 l'],
      async ({ ask, maja, on, late }) => ask(maja, 'tick_item', { ...on('Milk'), ...late() }),
    ],
    [
      'ticks both',
      ['x Mjölk 6 l'],
      async ({ ask, maja, on, late }) => {
        await ask(maja, 'tick_item', { ...on('Milk'), ...late() })
        await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
      },
    ],
    [
      'ticks both and then not one of them',
      ['Mjölk 6 l'],
      async ({ ask, maja, on, late }) => {
        await ask(maja, 'tick_item', { ...on('Milk'), ...late() })
        await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
        await ask(maja, 'untick_item', { ...on('Milk'), ...late(later(1)) })
      },
    ],
    [
      'ticks one and removes the other',
      ['x Mjölk 5 l'],
      async ({ ask, maja, on, late }) => {
        await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
        await ask(maja, 'remove_item', { ...on('Milk'), ...late() })
      },
    ],
    [
      'ticks one and clears what is ticked',
      ['Mjölk 1 l'],
      async ({ ask, maja, list_id, ids, on, late }) => {
        await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
        await ask(maja, 'clear_ticked', { list_id, item_ids: [ids.Mjölk], ...late(later(1)) })
      },
    ],
    [
      'ticks one and clears everything ticked',
      ['Mjölk 1 l'],
      async ({ ask, maja, list_id, on, late }) => {
        await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
        await ask(maja, 'clear_ticked', { list_id, ...late(later(1)) })
      },
    ],
    [
      'ticks and clears both',
      [],
      async ({ ask, maja, list_id, ids, on, late }) => {
        await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
        await ask(maja, 'tick_item', { ...on('Milk'), ...late() })
        const item_ids = [ids.Mjölk, ids.Milk]
        await ask(maja, 'clear_ticked', { list_id, item_ids, ...late(later(1)) })
      },
    ],
  ])('is only about that one when somebody %s', async (_, expected, change) => {
    const list = await openList()
    await list.merge(['Mjölk', 'Milk'])
    await change(list)

    expect(await list.shown()).toEqual(expected)
    expect((await list.items()).map(({ kept }) => kept)).toEqual(expected.map(() => null))
  })

  it('counts for the one who merged them too, on a phone that does not know yet', async () => {
    const { ask, elin, merge, on, late, shown } = await openList()
    await merge(['Mjölk', 'Milk'])
    await ask(elin, 'remove_item', { ...on('Milk'), ...late(later(1)) })

    expect(await shown()).toEqual(['Mjölk 5 l'])
  })

  it('is about both when it comes from somebody who knew', async () => {
    const { ask, maja, list_id, merge, on, late, shown } = await openList()
    await merge(['Mjölk', 'Milk'])
    const { seen } = await ask(maja, 'get_list', { list_id })
    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late(later(0), seen) })
    expect(await shown()).toEqual(['Mjölk 3 l'])

    await ask(maja, 'remove_item', { ...on('Milk'), ...late(later(1), seen) })
    expect(await shown()).toEqual([])
  })

  it('counts beside a whole amount that somebody had written of the one that is left', async () => {
    const { ask, elin, maja, merge, on, late, shown } = await openList(1)
    await ask(elin, 'set_item_amount', { ...on('Mjölk'), ...litres(5) })
    await merge(['Mjölk', 'Milk'])
    expect(await shown()).toEqual(['Mjölk 6 l'])

    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late() })

    expect(await shown()).toEqual(['Mjölk 8 l'])
  })

  it.each([
    ['is left out when a whole amount of both was written later', 5, ['Mjölk 7 l']],
    ['counts beside a whole amount of both that was written earlier', -5, ['Mjölk 10 l']],
  ])('%s', async (_, minutes, expected) => {
    const { ask, elin, maja, list_id, merge, on, late, shown } = await openList()
    await merge(['Mjölk', 'Milk'])
    const { seen } = await ask(elin, 'get_list', { list_id })
    await ask(elin, 'set_item_amount', { ...on('Mjölk'), ...litres(7), ...late(later(0), seen) })
    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late(later(-minutes)) })

    expect(await shown()).toEqual(expected)
  })

  it('leaves what somebody who knew has added since', async () => {
    const { ask, elin, maja, list_id, merge, on, late, shown, itemCalled } = await openList()
    await merge(['Mjölk', 'Milk'])
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk', ...litres(2) }] })
    await ask(maja, 'remove_item', { ...on('Milk'), ...late() })
    expect(await shown()).toEqual(['Mjölk 7 l'])

    await ask(maja, 'remove_item', { ...on('Mjölk'), ...late() })
    expect((await itemCalled('Mjölk')).kept?.removal.by.name).toBe('Maja Ek')
  })

  it('keeps the row with a mark when somebody else had changed the one that was removed', async () => {
    const { ask, elin, maja, merge, on, late, shown, itemCalled } = await openList()
    await ask(elin, 'add_comment', { item_id: on('Milk').item_id, text: 'Laktosfri' })
    await merge(['Mjölk', 'Milk'])
    await ask(maja, 'remove_item', { ...on('Milk'), ...late() })

    expect(await shown()).toEqual(['Mjölk 6 l'])
    expect((await itemCalled('Mjölk')).kept?.removal.by.name).toBe('Maja Ek')
  })

  const markOn = async ({ itemCalled }: Pick<OpenList, 'itemCalled'>) =>
    (await itemCalled('Mjölk')).kept?.removal.by.name

  const clearing = async ({ ask, on, late }: OpenList, who: Someone, name: 'Mjölk' | 'Milk') => {
    const { list_id, item_id } = on(name)
    await ask(who, 'tick_item', { ...on(name), ...late(later(1)) })
    await ask(who, 'clear_ticked', { list_id, item_ids: [item_id], ...late(later(2)) })
  }

  it.each<[string, string, string, (list: OpenList) => Promise<unknown>]>([
    [
      'an amount is written of the one that was removed, and the other was bought',
      'Mjölk 8 l',
      'Elin Ek',
      async (list) => {
        const { ask, elin, maja, on, late } = list
        await ask(elin, 'remove_item', { ...on('Mjölk'), ...late() })
        await clearing(list, maja, 'Milk')
        await ask(maja, 'set_item_amount', { ...on('Mjölk'), ...litres(8), ...late(later(3)) })
      },
    ],
    [
      'the one that was removed gets a comment, and the other was bought',
      'Mjölk 1 l',
      'Maja Ek',
      async (list) => {
        const { ask, elin, maja, on, late } = list
        await ask(maja, 'remove_item', { ...on('Milk'), ...late() })
        await clearing(list, elin, 'Mjölk')
        await ask(elin, 'add_comment', { item_id: on('Milk').item_id, text: 'x', ...late(later(3)) })
      },
    ],
    [
      'one person did away with both, and another writes how much of one',
      'Mjölk 3 l',
      'Elin Ek',
      async (list) => {
        const { ask, elin, maja, on, late } = list
        await ask(elin, 'remove_item', { ...on('Milk'), ...late() })
        await clearing(list, elin, 'Mjölk')
        await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late(later(3)) })
      },
    ],
  ])('brings back only that one, with a mark, when both were gone and %s', async (_, left, by, change) => {
    const list = await openList()
    await list.merge(['Mjölk', 'Milk'])
    await change(list)

    expect(await list.shown()).toEqual([left])
    expect(await markOn(list)).toBe(by)
  })

  it.each<[string, (list: OpenList, who: Someone, name: 'Mjölk' | 'Milk') => Promise<unknown>]>([
    ['cleared', clearing],
    [
      'put away',
      async ({ ask, ids, list_id, late }, who, name) => {
        await ask(who, 'tick_item', { list_id, item_id: ids[name], ...late(later(1)) })
        await ask(who, 'put_away', { list_id, items: [{ item_id: ids[name] }], ...late(later(2)) })
      },
    ],
  ])('is gone without a mark when two people have each %s one of them', async (_, takeOff) => {
    const list = await openList()
    await list.merge(['Mjölk', 'Milk'])
    await takeOff(list, list.maja, 'Mjölk')
    await takeOff(list, list.elin, 'Milk')

    expect(await list.items()).toEqual([])
  })

  it('keeps the mark of one of them while somebody changes the other, until that one is gone too', async () => {
    const list = await openList()
    const { ask, elin, maja, on, late, merge, shown } = list
    await ask(elin, 'set_item_amount', { ...on('Milk'), ...litres(2) })
    await merge(['Mjölk', 'Milk'])
    await ask(maja, 'remove_item', { ...on('Milk'), ...late(later(1)) })
    await ask(maja, 'add_comment', { item_id: on('Mjölk').item_id, text: 'x', ...late(later(2)) })
    expect(await shown()).toEqual(['Mjölk 7 l'])
    expect(await markOn(list)).toBe('Maja Ek')

    await ask(elin, 'remove_item', { ...on('Milk'), ...late(later(3)) })
    expect(await shown()).toEqual(['Mjölk 5 l'])
    expect(await markOn(list)).toBeUndefined()
  })

  it.each<[string, string[], (list: OpenList) => Promise<unknown>]>([
    [
      'was kept',
      ['Mjölk 6 l'],
      async (list) => {
        const { ask, elin, maja, ids, on, late } = list
        await ask(elin, 'add_comment', { item_id: ids.Mjölk, text: 'Laktosfri' })
        await ask(maja, 'remove_item', { ...on('Milk'), ...late(later(1)) })
        await ask(maja, 'remove_item', { ...on('Mjölk'), ...late(later(2)) })
        await ask(elin, 'resolve_kept', { item_id: ids.Mjölk, keep: true })
      },
    ],
    [
      'had been added to',
      ['Mjölk 8 l'],
      async (list) => {
        const { ask, add, maja, on, late } = list
        await add({ name: 'Mjölk', ...litres(2) })
        await ask(maja, 'remove_item', { ...on('Milk'), ...late(later(1)) })
        await ask(maja, 'remove_item', { ...on('Mjölk'), ...late(later(2)) })
      },
    ],
  ])('leaves the other when both were removed, but the row %s by somebody who knew', async (_, left, act) => {
    const list = await openList()
    await list.merge(['Mjölk', 'Milk'])
    await act(list)
    const { ask, nils, ids, late, shown } = list
    await ask(nils, 'add_comment', { item_id: ids.Milk, text: 'x', ...late(later(3)) })

    expect(await shown()).toEqual(left)
  })

  it('does not tick what somebody who knew has added since', async () => {
    const list = await openList()
    const { ask, add, maja, nils, on, late, merge, shown } = list
    await merge(['Mjölk', 'Milk'])
    await ask(maja, 'tick_item', { ...on('Mjölk'), ...late() })
    await add({ name: 'Mjölk', ...litres(2) })
    await ask(nils, 'tick_item', { ...on('Milk'), ...late(later(1)) })

    expect(await shown()).toEqual(['Mjölk 8 l'])
  })

  it('does not tick the one that somebody who knew wanted to keep', async () => {
    const list = await openList()
    const { ask, elin, maja, nils, ids, on, late, merge, shown } = list
    await merge(['Mjölk', 'Milk'])
    await ask(maja, 'tick_item', { ...on('Milk'), ...late() })
    await clearing(list, nils, 'Milk')
    expect(await markOn(list)).toBe('Nils Berg')

    await ask(elin, 'resolve_kept', { item_id: ids.Mjölk, keep: true })
    await clearing(list, maja, 'Mjölk')
    expect(await shown()).toEqual(['Mjölk 1 l'])
  })

  it('keeps the row with a mark when somebody else had changed the one that came back', async () => {
    const list = await openList()
    const { ask, maja, nils, ids, on, late, merge, shown } = list
    await merge(['Mjölk', 'Milk'])
    await clearing(list, maja, 'Mjölk')
    await ask(nils, 'remove_item', { ...on('Milk'), ...late(later(3)) })
    await ask(nils, 'untick_item', { ...on('Mjölk'), ...late(later(4)) })
    await ask(nils, 'add_comment', { item_id: ids.Milk, text: 'x', ...late(later(5)) })
    await ask(nils, 'remove_item', { ...on('Mjölk'), ...late(later(6)) })

    expect((await shown()).map((one) => one.replace('x ', ''))).toEqual(['Mjölk 6 l'])
    expect(await markOn(list)).toBe('Nils Berg')
  })

  it.each(['removed', 'bought'])(
    'keeps the row with a mark when an app needs more than there was of the one that was %s',
    async (how) => {
      const { ask, deps, elin, maja, list_id, add, merge, shown, itemCalled } = openHome()
      const rights: Right[] = ['lists:write', 'pantry:write']
      const app = makeApp(deps, elin, { rights, lists: 'every', households: 'every' })
      const need = async (mjolk: number, milk: number) =>
        ask(app, 'replace_needs', {
          list_id,
          needs: [
            { key: 'a', name: 'Mjölk', ...litres(mjolk) },
            { key: 'b', name: 'Milk', ...litres(milk) },
          ],
        })
      await add({ name: 'Mjölk', ...litres(5) }, { name: 'Milk', ...litres(1) })
      await need(2, 3)
      const { id: item_id } = await itemCalled('Milk')
      const { seen } = await ask(maja, 'get_list', { list_id })
      const late = (minutes: number) => ({
        change: { id: crypto.randomUUID(), made_at: later(minutes), seen },
      })
      await merge(['Mjölk', 'Milk'])
      await need(2, 10)
      const before = await shown()

      if (how === 'removed') await ask(maja, 'remove_item', { list_id, item_id, ...late(1) })
      else {
        await ask(maja, 'tick_item', { list_id, item_id, ...late(1) })
        await ask(maja, 'clear_ticked', { list_id, item_ids: [item_id], ...late(2) })
      }

      expect(await shown()).toEqual(before)
      expect((await itemCalled('Mjölk')).kept?.removal.by.name).toBe('Maja Ek')
    },
  )

  it('brings back the one that somebody else removed, when it is added by its name', async () => {
    const { ask, elin, maja, list_id, on, late, merge, items, shown } = await openList()
    await merge(['Mjölk', 'Milk'])
    await ask(elin, 'remove_item', { ...on('Mjölk'), ...late() })
    await ask(maja, 'remove_item', { ...on('Milk'), ...late(later(1)) })
    expect(await shown()).toEqual([])

    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk', ...litres(3) }], ...late(later(2)) })
    expect(await shown()).toEqual(['Mjölk 8 l'])
    expect(only(await items()).kept?.removal.by.name).toBe('Elin Ek')
  })

  it('keeps the links of recipes, and shows a private one only to whoever added it', async () => {
    const { ask, elin, maja, list_id, merge, on, late, itemCalled } = await openList()
    const from = (recipe: string) => ({
      recipe_name: recipe,
      recipe_url: `https://recipes.example/${recipe}`,
    })
    const add = async (who: Someone, name: string, recipe: string, when = {}) =>
      ask(who, 'add_items', {
        list_id,
        items: [{ name, ...litres(1), ...from(recipe), recipe_private: true }],
        ...when,
      })
    await add(elin, 'Milk', 'gruel')
    await merge(['Mjölk', 'Milk'])
    await add(maja, 'Mjölk', 'cake', late())
    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(2), ...late() })

    const links = (item: Item) => item.parts.filter(({ kind }) => kind === 'recipe').map(({ url }) => url)
    expect(links(await itemCalled('Mjölk', elin))).toEqual(['https://recipes.example/gruel', null])
    expect(links(await itemCalled('Mjölk', maja))).toEqual([null, 'https://recipes.example/cake'])
  })

  it('finds its half after more rows have been merged, whichever is left', async () => {
    const { ask, maja, add, merge, on, late, shown } = await openList()
    await add({ name: 'Leche', ...litres(10) }, { name: 'Lait', ...litres(20) })
    await merge(['Mjölk', 'Milk'])
    await merge(['Leche', 'Mjölk'])
    await merge(['Leche', 'Lait'])
    expect(await shown()).toEqual(['Leche 36 l'])

    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late() })
    expect(await shown()).toEqual(['Leche 38 l'])

    await ask(maja, 'remove_item', { ...on('Mjölk'), ...late() })
    expect(await shown()).toEqual(['Leche 33 l'])

    await ask(maja, 'remove_item', { ...on('Milk'), ...late() })
    expect(await shown()).toEqual(['Leche 30 l'])
  })

  it('is about what was one already when the maker knew of the first merge only', async () => {
    const { ask, maja, list_id, add, merge, on, late, shown } = await openList()
    await add({ name: 'Leche', ...litres(10) })
    await merge(['Mjölk', 'Milk'])
    const { seen } = await ask(maja, 'get_list', { list_id })
    await merge(['Leche', 'Mjölk'])

    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(7), ...late(later(0), seen) })

    expect(await shown()).toEqual(['Leche 17 l'])
  })

  it('goes on counting what an app needs, and counts it as dealt with when its half is removed', async () => {
    const { ask, deps, elin, maja, list_id, add, merge, shown, itemCalled } = openHome()
    const rights: Right[] = ['lists:write', 'pantry:write']
    const app = makeApp(deps, elin, { rights, lists: 'every', households: 'every' })
    const need = async (amount: number) =>
      ask(app, 'replace_needs', { list_id, needs: [{ key: 'a', name: 'Milk', ...litres(amount) }] })
    await add({ name: 'Mjölk', ...litres(5) })
    await need(2)
    const { id: item_id } = await itemCalled('Milk')
    const { seen } = await ask(maja, 'get_list', { list_id })
    await merge(['Mjölk', 'Milk'])
    expect(await shown()).toEqual(['Mjölk 7 l'])
    const change = { id: crypto.randomUUID(), made_at: later(0), seen }
    await ask(maja, 'remove_item', { list_id, item_id, change })
    expect(await shown()).toEqual(['Mjölk 5 l'])

    await need(3)
    expect(await shown()).toEqual(['Mjölk 6 l'])
  })

  it('is about the whole row when the merge is older than what is remembered', async () => {
    const { ask, db, elin, maja, merge, on, late, shown } = await openList()
    await merge(['Mjölk', 'Milk'])
    await ask(elin, 'add_items', { list_id: on('Milk').list_id, items: [{ name: 'Bröd' }] })
    prune(db, new Date(later(31 * 24 * 60)))
    await ask(maja, 'set_item_amount', { ...on('Milk'), ...litres(3), ...late() })

    expect(await shown()).toEqual(['Bröd', 'Mjölk 3 l'])
  })
})

const openPantry = async (mjolk: NewThing['stock'], milk: NewThing['stock']) => {
  const home = openHome()
  const { ask, have, maja, elin, household_id, thingCalled, stockOf } = home
  await have({ name: 'Mjölk', stock: mjolk }, { name: 'Milk', stock: milk })
  const ids = { Mjölk: (await thingCalled('Mjölk')).id, Milk: (await thingCalled('Milk')).id }
  const { seen } = await ask(maja, 'get_pantry', { household_id })
  const late = (made_at = new Date().toISOString()) => ({
    change: { id: crypto.randomUUID(), made_at, seen },
  })
  const merge = async (who: Someone = elin) =>
    ask(who, 'merge_things', { thing_id: ids.Mjölk, other_id: ids.Milk })
  const left = async () => stockOf(await thingCalled('Mjölk'))

  return { ...home, ids, late, left, mergeBoth: merge }
}

type OpenPantry = Awaited<ReturnType<typeof openPantry>>

const nowhere = { place_id: null }

describe('a change to one of two things that have been made one meanwhile', () => {
  it.each<[string, string, (pantry: OpenPantry) => Promise<unknown>]>([
    [
      'counts the other',
      '7 l',
      async ({ ask, maja, ids, late }) =>
        ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, level: 'some', ...litres(2), ...late() }),
    ],
    [
      'counts the one that is left',
      '3 l',
      async ({ ask, maja, ids, late }) =>
        ask(maja, 'set_stock', { thing_id: ids.Mjölk, ...nowhere, level: 'some', ...litres(2), ...late() }),
    ],
    [
      'counts by adding it with its amount',
      '7 l',
      async ({ ask, maja, household_id, late }) =>
        ask(maja, 'add_things', {
          household_id,
          things: [{ name: 'Milk', stock: [litres(2)] }],
          ...late(),
        }),
    ],
    [
      'has plenty of the other',
      'plenty',
      async ({ ask, maja, ids, late }) =>
        ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, level: 'plenty', ...late() }),
    ],
    [
      'uses up the other',
      '5 l',
      async ({ ask, maja, ids, late }) => ask(maja, 'use_up', { thing_id: ids.Milk, ...nowhere, ...late() }),
    ],
    [
      'uses up both',
      'out',
      async ({ ask, maja, ids, late }) => {
        await ask(maja, 'use_up', { thing_id: ids.Milk, ...nowhere, ...late() })
        await ask(maja, 'use_up', { thing_id: ids.Mjölk, ...nowhere, ...late() })
      },
    ],
    [
      'removes the other',
      '5 l',
      async ({ ask, maja, ids, late }) => ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late() }),
    ],
    [
      'removes the other and then regrets it',
      '6 l',
      async ({ ask, maja, ids, late }) => {
        await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late() })
        await ask(maja, 'restore_thing', { thing_id: ids.Milk, ...late(later(1)) })
      },
    ],
  ])('is only about that one when somebody %s', async (_, expected, change) => {
    const pantry = await openPantry([litres(5)], [litres(1)])
    await pantry.mergeBoth()
    await change(pantry)

    expect(await pantry.left()).toEqual({ nowhere: expected })
    expect((await pantry.thingCalled('Mjölk')).kept).toBe(null)
  })

  it('adds what was put away before the other was counted', async () => {
    const { ask, elin, maja, list_id, ids, late, left, mergeBoth } = await openPantry([litres(5)], undefined)
    await ask(elin, 'set_stock', {
      thing_id: ids.Milk,
      ...nowhere,
      level: 'some',
      ...litres(1),
      change: { id: crypto.randomUUID(), made_at: later(0), seen: 1000 },
    })
    const id = crypto.randomUUID()
    await ask(maja, 'add_items', { list_id, items: [{ id, name: 'Mjölk' }] })
    await mergeBoth()
    await ask(maja, 'put_away', { list_id, items: [{ item_id: id, ...litres(2) }], ...late(later(-0.001)) })

    expect(await left()).toEqual({ nowhere: '8 l' })
  })

  it('is about each place by itself', async () => {
    const { ask, elin, maja, household_id, have, place, thingCalled, stockOf } = openHome()
    const [fridge, cellar] = [await place('Kylen'), await place('Källaren')]
    await have(
      { name: 'Mjölk', stock: [{ place_id: fridge, ...litres(5) }] },
      {
        name: 'Milk',
        stock: [
          { place_id: fridge, ...litres(1) },
          { place_id: cellar, ...litres(4) },
        ],
      },
    )
    const [mjolk, milk] = [await thingCalled('Mjölk'), await thingCalled('Milk')]
    const { seen } = await ask(maja, 'get_pantry', { household_id })
    const late = () => ({ change: { id: crypto.randomUUID(), made_at: later(0), seen } })
    await ask(elin, 'merge_things', { thing_id: mjolk.id, other_id: milk.id })
    const left = async () => stockOf(await thingCalled('Mjölk'))

    await ask(maja, 'move_stock', {
      thing_id: milk.id,
      from_place_id: cellar,
      to_place_id: fridge,
      ...late(),
    })
    expect(await left()).toEqual({ [fridge]: '10 l', [cellar]: 'out' })

    await ask(maja, 'remove_thing', { thing_id: milk.id, ...late() })
    expect(await left()).toEqual({ [fridge]: '5 l' })
  })

  it('leaves a count of both that somebody made who knew', async () => {
    const { ask, elin, maja, ids, late, left, mergeBoth } = await openPantry([litres(5)], [litres(1)])
    await mergeBoth()
    const count = { ...nowhere, level: 'some' as const }
    await ask(elin, 'set_stock', { thing_id: ids.Mjölk, ...count, ...litres(4) })
    await ask(maja, 'set_stock', { thing_id: ids.Milk, ...count, ...litres(2), ...late(later(1)) })

    expect(await left()).toEqual({ nowhere: '4 l' })
  })

  it('counts from nothing when somebody who knew had used up both', async () => {
    const { ask, elin, maja, ids, late, left, mergeBoth } = await openPantry([litres(5)], [litres(1)])
    await mergeBoth()
    await ask(elin, 'use_up', { thing_id: ids.Mjölk, ...nowhere })
    const count = { thing_id: ids.Milk, ...nowhere, level: 'some' as const, ...litres(2) }
    await ask(maja, 'set_stock', { ...count, ...late(later(1)) })

    expect(await left()).toEqual({ nowhere: '2 l' })
  })

  it('keeps the thing with a mark when somebody else had changed what was removed', async () => {
    const { ask, elin, maja, ids, late, left, mergeBoth, thingCalled } = await openPantry(
      [litres(5)],
      [litres(1)],
    )
    await ask(elin, 'add_comment', { thing_id: ids.Milk, text: 'Laktosfri' })
    await mergeBoth()
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late() })

    expect(await left()).toEqual({ nowhere: '6 l' })
    expect((await thingCalled('Mjölk')).kept?.removal.by.name).toBe('Maja Ek')
  })

  it.each<[string, string, (pantry: OpenPantry) => Promise<unknown>]>([
    [
      'puts the other in another box',
      'A, C',
      async ({ ask, maja, ids, late }) =>
        ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, spot: 'C', ...late() }),
    ],
    [
      'puts the one that is left in another box',
      'C, B',
      async ({ ask, maja, ids, late }) =>
        ask(maja, 'set_stock', { thing_id: ids.Mjölk, ...nowhere, spot: 'C', ...late() }),
    ],
    [
      'takes both out of their boxes',
      '',
      async ({ ask, maja, ids, late }) => {
        await ask(maja, 'set_stock', { thing_id: ids.Mjölk, ...nowhere, spot: '', ...late() })
        await ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, spot: '', ...late(later(1)) })
      },
    ],
    [
      'puts the other in another box after somebody has counted them together',
      'A, C',
      async ({ ask, elin, maja, ids, late }) => {
        await ask(elin, 'set_stock', { thing_id: ids.Mjölk, ...nowhere, level: 'some', ...litres(6) })
        await ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, spot: 'C', ...late() })
      },
    ],
    [
      'said it before somebody chose a box for them together',
      'D',
      async ({ ask, elin, maja, ids, late }) => {
        const before = late(later(-1))
        await ask(elin, 'set_stock', { thing_id: ids.Mjölk, ...nowhere, spot: 'D' })
        await ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, spot: 'C', ...before })
      },
    ],
    [
      'says it after somebody chose a box for them together',
      'C',
      async ({ ask, elin, maja, ids, late }) => {
        await ask(elin, 'set_stock', { thing_id: ids.Mjölk, ...nowhere, spot: 'D' })
        await ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, spot: 'C', ...late(later(1)) })
      },
    ],
  ])('leaves the box of the other and the amount: someone %s', async (_, spot, change) => {
    const pantry = await openPantry([{ ...litres(5), spot: 'A' }], [{ ...litres(1), spot: 'B' }])
    await pantry.mergeBoth()
    await change(pantry)

    expect((await pantry.thingCalled('Mjölk')).stock).toMatchObject([{ spot, amounts: [litres(6)] }])
  })

  it('moves only the one that somebody moved to a box in another place', async () => {
    const { ask, maja, ids, late, mergeBoth, place, thingCalled } = await openPantry(
      [{ ...litres(5), spot: 'A' }],
      [{ ...litres(1), spot: 'B' }],
    )
    const cellar = await place('Källaren')
    await mergeBoth()
    const where = { from_place_id: null, to_place_id: cellar, spot: 'C' }
    await ask(maja, 'move_stock', { thing_id: ids.Milk, ...where, ...late() })

    const { stock } = await thingCalled('Mjölk')
    expect(stock.find(({ place_id }) => place_id === null)).toMatchObject({ spot: 'A', amounts: [litres(5)] })
    expect(stock.find(({ place_id }) => place_id === cellar)).toMatchObject({
      spot: 'C',
      amounts: [litres(1)],
    })
  })

  it.each<[string, 'Mjölk' | 'Milk']>([
    ['A', 'Mjölk'],
    ['B', 'Milk'],
  ])('brings back only the box %s of the one that is counted when both were removed', async (spot, name) => {
    const { ask, maja, elin, ids, late, mergeBoth, thingCalled } = await openPantry(
      [{ ...litres(5), spot: 'A' }],
      [{ ...litres(1), spot: 'B' }],
    )
    await mergeBoth()
    await ask(elin, 'remove_thing', { thing_id: ids.Mjölk, ...late() })
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
    await ask(elin, 'set_stock', { thing_id: ids[name], ...nowhere, level: 'plenty', ...late(later(2)) })

    expect((await thingCalled('Mjölk')).stock).toMatchObject([{ spot, level: 'plenty' }])
  })

  it('counts only what was put in after it was used up, by somebody who did not know of that', async () => {
    const { ask, add, maja, elin, list_id, ids, late, left, mergeBoth, itemCalled } = await openPantry(
      [litres(4)],
      undefined,
    )
    await add({ name: 'Mjölk' })
    const { id: item_id } = await itemCalled('Mjölk')
    await ask(elin, 'use_up', { thing_id: ids.Mjölk, ...nowhere })
    await ask(maja, 'put_away', { list_id, items: [{ item_id, ...litres(2) }], ...late(later(1)) })
    expect(await left()).toEqual({ nowhere: '2 l' })

    await mergeBoth()
    expect(await left()).toEqual({ nowhere: '2 l' })
  })

  it('brings back only the one that is counted when both were removed', async () => {
    const { ask, maja, elin, ids, late, left, mergeBoth, thingCalled } = await openPantry(
      [litres(5)],
      [litres(1)],
    )
    await mergeBoth()
    await ask(elin, 'remove_thing', { thing_id: ids.Mjölk, ...late() })
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
    await ask(elin, 'set_stock', { thing_id: ids.Milk, ...nowhere, level: 'plenty', ...late(later(2)) })

    expect(await left()).toEqual({ nowhere: 'plenty' })
    expect((await thingCalled('Mjölk')).kept?.removal.by.name).toBe('Maja Ek')
  })

  it.each<[string, string, (pantry: OpenPantry) => Promise<unknown>]>([
    [
      'counts the other',
      '7 l',
      async ({ ask, maja, ids, late }) => {
        const count = { ...nowhere, level: 'some' as const, ...litres(2) }
        await ask(maja, 'set_stock', { thing_id: ids.Milk, ...count, ...late(later(3)) })
      },
    ],
    [
      'uses up the other',
      '5 l',
      async ({ ask, maja, ids, late }) =>
        ask(maja, 'use_up', { thing_id: ids.Milk, ...nowhere, ...late(later(3)) }),
    ],
  ])('leaves the one that somebody who knew restored when somebody %s', async (_, expected, change) => {
    const pantry = await openPantry([litres(5)], [litres(1)])
    const { ask, elin, maja, ids, late, left, mergeBoth } = pantry
    await mergeBoth()
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
    await ask(maja, 'remove_thing', { thing_id: ids.Mjölk, ...late(later(2)) })
    await ask(elin, 'restore_thing', { thing_id: ids.Mjölk })
    expect(await left()).toEqual({ nowhere: '5 l' })

    await change(pantry)
    expect(await left()).toEqual({ nowhere: expected })
  })

  it('knows which one was there last when the other is removed again', async () => {
    const { ask, elin, maja, ids, late, left, mergeBoth } = await openPantry([litres(5)], [litres(1)])
    await mergeBoth()
    await ask(elin, 'remove_thing', { thing_id: ids.Mjölk, ...late() })
    await ask(elin, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
    await ask(maja, 'remove_thing', { thing_id: ids.Mjölk, ...late(later(2)) })
    await ask(maja, 'set_stock', { thing_id: ids.Milk, ...nowhere, level: 'plenty', ...late(later(3)) })

    expect(await left()).toEqual({ nowhere: 'plenty' })
  })

  it('does not empty the one that is left when somebody uses up the one that is gone', async () => {
    const { ask, elin, maja, ids, late, left, mergeBoth } = await openPantry([litres(5)], [litres(1)])
    await mergeBoth()
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
    await ask(maja, 'remove_thing', { thing_id: ids.Mjölk, ...late(later(2)) })
    await ask(elin, 'use_up', { thing_id: ids.Milk, ...nowhere, ...late(later(3)) })
    await ask(elin, 'add_comment', { thing_id: ids.Mjölk, text: 'x', ...late(later(4)) })

    expect(await left()).toEqual({ nowhere: '5 l' })
  })

  it.each<[string, (pantry: OpenPantry) => Promise<unknown>]>([
    [
      'before it was removed',
      async ({ ask, elin, maja, ids, late }) => {
        await ask(maja, 'use_up', { thing_id: ids.Milk, ...nowhere, ...late(later(3)) })
        await ask(elin, 'remove_thing', { thing_id: ids.Milk, ...late(later(4)) })
      },
    ],
    [
      'after it was removed',
      async ({ ask, elin, maja, ids, late }) => {
        await ask(elin, 'remove_thing', { thing_id: ids.Milk, ...late(later(3)) })
        await ask(maja, 'use_up', { thing_id: ids.Milk, ...nowhere, ...late(later(4)) })
      },
    ],
  ])('leaves the one that is left when somebody used up the other %s', async (_, change) => {
    const pantry = await openPantry([litres(5)], [litres(1)])
    const { ask, elin, maja, list_id, add, ids, itemCalled, late, left, mergeBoth, thingCalled } = pantry
    await add({ name: 'Mjölk' })
    const { id: item_id } = await itemCalled('Mjölk')
    await mergeBoth()
    const some = { ...nowhere, level: 'some' as const }
    await ask(elin, 'set_stock', { thing_id: ids.Milk, ...some, ...litres(2), ...late(later(1)) })
    await ask(maja, 'set_stock', { thing_id: ids.Mjölk, ...some, ...litres(7), ...late(later(2)) })
    await change(pantry)
    expect(await left()).toEqual({ nowhere: '7 l' })
    expect((await thingCalled('Mjölk')).kept).toBe(null)

    await ask(elin, 'put_away', { list_id, items: [{ item_id, ...litres(1) }], ...late(later(5)) })
    expect(await left()).toEqual({ nowhere: '8 l' })
  })

  it('keeps the thing with a mark when somebody who knew had wanted to keep it', async () => {
    const { ask, elin, maja, ids, late, left, mergeBoth, thingCalled } = await openPantry(
      [litres(5)],
      [litres(1)],
    )
    await ask(elin, 'add_comment', { thing_id: ids.Milk, text: 'Laktosfri' })
    await mergeBoth()
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
    await ask(elin, 'resolve_kept', { thing_id: ids.Mjölk, keep: true })
    await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(2)) })

    expect(await left()).toEqual({ nowhere: '6 l' })
    expect((await thingCalled('Mjölk')).kept?.removal.by.name).toBe('Maja Ek')
  })

  it('does not take away the names of the other when somebody writes other names', async () => {
    const { ask, maja, ids, late, mergeBoth, thingCalled } = await openPantry([], [])
    await mergeBoth()
    await ask(maja, 'update_thing', { thing_id: ids.Milk, other_names: ['Leche'], ...late(later(1)) })

    expect((await thingCalled('Mjölk')).other_names).toEqual(['Milk', 'Leche'])
  })

  it('keeps the name in a language that was chosen by merging them', async () => {
    const { ask, elin, maja, ids, late, mergeBoth, thingCalled } = await openPantry([], [])
    const inEnglish = (name: string) => ({ lang_names: [{ lang: 'en' as const, name }] })
    await ask(elin, 'update_thing', { thing_id: ids.Mjölk, ...inEnglish('Whole milk'), ...late(later(-5)) })
    await ask(elin, 'update_thing', { thing_id: ids.Milk, ...inEnglish('Skim milk') })
    await mergeBoth()
    expect(await thingCalled('Mjölk')).toMatchObject({
      other_names: ['Milk', 'Skim milk'],
      ...inEnglish('Whole milk'),
    })

    await ask(maja, 'update_thing', { thing_id: ids.Milk, ...inEnglish('Zero-fat milk'), ...late(later(-1)) })
    expect(await thingCalled('Mjölk')).toMatchObject(inEnglish('Whole milk'))
  })

  it('goes on after a place is gone', async () => {
    const { ask, elin, maja, household_id, have, place, thingCalled, stockOf } = openHome()
    const [fridge, cellar] = [await place('Kylen'), await place('Källaren')]
    const stock = (amount: number) => [
      { place_id: fridge, ...litres(amount) },
      { place_id: cellar, ...litres(amount) },
    ]
    await have({ name: 'Mjölk', stock: stock(5) }, { name: 'Milk', stock: stock(1) })
    const [mjolk, milk] = [await thingCalled('Mjölk'), await thingCalled('Milk')]
    const { seen } = await ask(maja, 'get_pantry', { household_id })
    await ask(elin, 'merge_things', { thing_id: mjolk.id, other_id: milk.id })
    await ask(elin, 'remove_place', { place_id: cellar })
    const change = { id: crypto.randomUUID(), made_at: later(0), seen }
    const counted: InputOf<'set_stock'> = { thing_id: milk.id, place_id: fridge, level: 'some', change }
    await ask(maja, 'set_stock', { ...counted, ...litres(2) })

    expect(stockOf(await thingCalled('Mjölk'))).toEqual({ [fridge]: '7 l', nowhere: '6 l' })
  })
})

describe('putting away one of two rows that have been made one meanwhile', () => {
  it('puts it with its own thing once, and leaves the rest on the list', async () => {
    const { ask, maja, list_id, ids, have, merge, late, shown, thingCalled, stockOf } = await openList()
    await have({ name: 'Mjölk' }, { name: 'Milk' })
    await merge(['Mjölk', 'Milk'])
    const put = async () =>
      ask(maja, 'put_away', { list_id, items: [{ item_id: ids.Milk, ...litres(1) }], ...late() })
    await put()
    await put()

    expect(await shown()).toEqual(['Mjölk 5 l'])
    expect(stockOf(await thingCalled('Milk'))).toEqual({ nowhere: '1 l' })
    expect(stockOf(await thingCalled('Mjölk'))).toEqual({})
  })

  it('puts it with what is left at home after the same person had removed what there was of it', async () => {
    const { ask, maja, list_id, ids, have, merge, late, thingCalled, stockOf } = await openList()
    await have({ name: 'Mjölk', stock: [litres(3)] }, { name: 'Milk', stock: [litres(9)] })
    const { id: thing_id } = await thingCalled('Milk')
    const before = late(later(1), (await ask(maja, 'get_list', { list_id })).seen)
    await merge(['Mjölk', 'Milk'], { in_pantry_too: true })
    expect(stockOf(await thingCalled('Mjölk'))).toEqual({ nowhere: '12 l' })

    await ask(maja, 'remove_thing', { thing_id, ...before })
    const change = { ...before.change, id: crypto.randomUUID(), made_at: later(2) }
    await ask(maja, 'put_away', { list_id, items: [{ item_id: ids.Milk, ...litres(1) }], change })
    expect(stockOf(await thingCalled('Mjölk'))).toEqual({ nowhere: '4 l' })
  })

  it.each(
    ['rows and things', 'things only', 'things before rows', 'rows before things'].flatMap((merged) => [
      { merged, other_names: [] },
      { merged, other_names: ['Milk'] },
    ]),
  )(
    'puts it with the one it was, whatever that is called now, after a merge of $merged when it is also called $other_names',
    async ({ merged, other_names }) => {
      const home = await openList()
      const { ask, elin, maja, list_id, ids, have, place, merge, mergeInPantry, late, thingCalled, stockOf } =
        home
      const place_id = await place('Skåp')
      await have(
        { name: 'Mjölk', stock: [{ place_id, spot: 'A', ...litres(2) }] },
        { name: 'Milk', stock: [{ place_id, spot: 'A', ...litres(1) }] },
      )
      await ask(elin, 'update_thing', { thing_id: (await thingCalled('Mjölk')).id, other_names })
      const { id: thing_id } = await thingCalled('Milk')
      const { seen } = await ask(maja, 'get_list', { list_id })
      if (merged === 'things only' || merged === 'things before rows') await mergeInPantry(['Mjölk', 'Milk'])
      if (merged !== 'things only') {
        await merge(['Mjölk', 'Milk'], { in_pantry_too: merged === 'rows and things' })
      }
      if (merged === 'rows before things') await mergeInPantry(['Mjölk', 'Milk'])

      const items = [{ item_id: ids.Milk, place_id, spot: 'B', ...litres(5) }]
      await ask(maja, 'put_away', { list_id, items, ...late(later(1), seen) })
      const count = { thing_id, place_id, level: 'some' as const, ...litres(6) }
      await ask(maja, 'set_stock', { ...count, ...late(later(2), seen) })

      const thing = await thingCalled('Mjölk')
      expect(stockOf(thing)).toEqual({ [place_id]: '8 l' })
      expect(thing.stock.map(({ spot }) => spot)).toEqual(['A, B'])
    },
  )

  it.each<[string, string, (pantry: OpenPantry, item_id: string) => Promise<unknown>]>([
    [
      'puts it away',
      '8 l',
      async ({ ask, maja, list_id, late }, item_id) =>
        ask(maja, 'put_away', { list_id, items: [{ item_id, ...litres(3) }], ...late(later(2)) }),
    ],
    [
      'adds it',
      '3 l',
      async ({ ask, maja, household_id, late }) =>
        ask(maja, 'add_things', {
          household_id,
          things: [{ name: 'Mjölk', stock: [litres(3)] }],
          ...late(later(2)),
        }),
    ],
  ])(
    'brings back the one that somebody else removed, when whoever removed the other %s',
    async (_, expected, change) => {
      const pantry = await openPantry([litres(5)], [litres(1)])
      const { ask, elin, maja, add, ids, itemCalled, late, left, mergeBoth, things } = pantry
      await add({ name: 'Mjölk' })
      const { id: item_id } = await itemCalled('Mjölk')
      await mergeBoth()
      await ask(elin, 'remove_thing', { thing_id: ids.Mjölk, ...late() })
      await ask(maja, 'remove_thing', { thing_id: ids.Milk, ...late(later(1)) })
      expect(await things()).toEqual([])

      await change(pantry, item_id)
      expect(await left()).toEqual({ nowhere: expected })
      expect(only(await things())).toMatchObject({
        id: ids.Mjölk,
        kept: { removal: { by: { name: 'Elin Ek' } } },
      })
    },
  )

  it('puts both away when both are put away', async () => {
    const { ask, maja, list_id, ids, have, merge, late, shown, things, stockOf } = await openList()
    await have({ name: 'Mjölk' }, { name: 'Milk' })
    await merge(['Mjölk', 'Milk'], { in_pantry_too: true })
    const items = [
      { item_id: ids.Mjölk, ...litres(5) },
      { item_id: ids.Milk, ...litres(1) },
    ]
    await ask(maja, 'put_away', { list_id, items, ...late() })

    expect(await shown()).toEqual([])
    expect(stockOf(only(await things()))).toEqual({ nowhere: '6 l' })
  })
})
