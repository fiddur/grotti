import type { InputOf } from '@grotti/shared'

import { goneSince } from '@grotti/shared'
import { expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { member } from '../db/schema.ts'
import { openHome } from '../testing/home.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { readThings } from './things.ts'

type Home = ReturnType<typeof openHome>

const litres = (amount: number) => ({ amount, unit: 'l' })

const nowhere = { place_id: null }

const later = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString()

const randomFrom = (seed: number) => {
  const state = { at: seed }

  return (below: number): number => {
    state.at = (state.at * 1103515245 + 12345) % 2147483648

    return Math.floor((state.at / 2147483648) * below)
  }
}

interface Change {
  of: string
  is_removal: boolean
  is_new: boolean
  make: (home: Home, seen: number, ids: Record<string, string>) => Promise<unknown>
}

const randomChange = (random: ReturnType<typeof randomFrom>, minutes: number): Change => {
  const [which, name, amount] = [random(17), random(2) === 0 ? 'Mjölk' : 'Milk', random(9) + 1]
  const isElin = random(2) === 0
  const change = { id: crypto.randomUUID(), made_at: later(minutes) }

  const make: Change['make'] = async (home, seen, ids) => {
    const { ask, elin, maja, household_id, list_id } = home
    const who = isElin ? elin : maja
    const [item_id = '', thing_id = ''] = [ids[name], ids[`${name} at home`]]
    const [on, there] = [
      { list_id, item_id, change: { ...change, seen } },
      { thing_id, change: { ...change, seen } },
    ]
    const some = litres(amount)
    const all: (() => Promise<unknown>)[] = [
      () => ask(who, 'set_item_amount', { ...on, ...some }),
      () => ask(who, 'set_item_amount', { ...on, amount: null, unit: null }),
      () => ask(who, 'tick_item', on),
      () => ask(who, 'untick_item', on),
      () => ask(who, 'add_items', { ...on, items: [{ id: item_id, name, ...some }] }),
      () => ask(who, 'use_up', { ...there, ...nowhere }),
      () => ask(who, 'set_stock', { ...there, ...nowhere, level: 'plenty' }),
      () => ask(who, 'remove_thing', there),
      () => ask(who, 'add_comment', { item_id, text: 'x', change: on.change }),
      () => ask(who, 'remove_item', on),
      async () => {
        await ask(who, 'tick_item', on)
        const clear = { id: crypto.randomUUID(), made_at: later(minutes + 0.5), seen }

        return ask(who, 'clear_ticked', { list_id, item_ids: [item_id], change: clear })
      },
      () => ask(who, 'put_away', { ...on, items: [{ item_id, ...some }] }),
      () => ask(who, 'set_stock', { ...there, ...nowhere, level: 'some', ...some }),
      () => ask(who, 'put_off_item', on),
      () => ask(who, 'bring_back_item', on),
      () => ask(who, 'add_things', { household_id, things: [{ name, stock: [some] }], change: on.change }),
      () => ask(who, 'restore_thing', there),
    ]

    return all[which]?.()
  }

  return { of: `${isElin} ${name}`, is_removal: which === 7, is_new: which === 11 || which === 15, make }
}

const withoutNewThings = (changes: readonly Change[]): Change[] =>
  changes.filter(
    ({ of, is_new }, at) => !is_new || !changes.slice(0, at).some((one) => one.is_removal && one.of === of),
  )

const ways = ['rows before things', 'things before rows', 'rows and things'] as const

const mergeWhatIsThere = async (
  { ask, elin, list_id, items, things }: ReturnType<typeof openHome>,
  way: (typeof ways)[number],
) => {
  const mergeRows = async () => {
    const [item, other_item] = await items()
    if (item === undefined || other_item === undefined) return
    const both = { list_id, item_id: item.id, other_id: other_item.id }
    await ask(elin, 'merge_items', { ...both, in_pantry_too: way === 'rows and things' })
  }
  if (way !== 'things before rows') await mergeRows()
  const [thing, other_thing] = await things()
  if (thing !== undefined && other_thing !== undefined) {
    await ask(elin, 'merge_things', { thing_id: thing.id, other_id: other_thing.id })
  }
  if (way === 'things before rows') await mergeRows()
}

it.each(ways)(
  'gives the same as when they are made one after all of it, %s',
  async (way) => {
    for (const seed of Array.from({ length: 40 }, (_, at) => at + 1)) {
      const random = randomFrom(seed)
      const changes = withoutNewThings(Array.from({ length: 6 }, (_, at) => randomChange(random, at + 1)))
      const [mjolk, milk] = [random(9) + 1, random(9) + 1]

      const after = async (order: 'merged first' | 'merged last') => {
        const home = openHome()
        const { ask, maja, list_id, add, have, items, things, itemCalled, thingCalled, shown, stockOf } = home
        await have({ name: 'Mjölk', stock: [litres(mjolk)] }, { name: 'Milk', stock: [litres(milk)] })
        await add({ name: 'Mjölk', ...litres(mjolk) }, { name: 'Milk', ...litres(milk) })
        const ids = Object.fromEntries(
          await Promise.all(
            ['Mjölk', 'Milk'].flatMap((name) => [
              itemCalled(name).then(({ id }) => [name, id]),
              thingCalled(name).then(({ id }) => [`${name} at home`, id]),
            ]),
          ),
        )
        const { seen } = await ask(maja, 'get_list', { list_id })
        const run = async () => {
          for (const { make } of changes) await make(home, seen, ids)
        }
        if (order === 'merged last') await run()
        const marked = (await items()).some(({ kept }) => kept !== null)
        await mergeWhatIsThere(home, way)
        if (order === 'merged first') await run()

        return {
          amounts: (await shown()).map((one) => one.replace('Milk', 'Mjölk')),
          put_off: (await items()).map(({ next_time = [] }) => next_time.length > 0),
          is_marked: marked || (await items()).some(({ kept }) => kept !== null),
          stock: (await things()).map((one) => stockOf(one)),
        }
      }

      expect({ seed, ...(await after('merged first')) }).toEqual({ seed, ...(await after('merged last')) })
    }
  },
  60_000,
)

type Name = 'Mjölk' | 'Milk'

interface Step {
  doing: string
  name: Name
  amount: number
  by: 'maja' | 'olle'
  minutes: number
}

interface World extends Home {
  is_merged: boolean
  olle: Someone
  ids: Record<Name, string>
  seen: number
}

type Doing<In extends World> = (world: In, step: Step) => Promise<unknown>

const randomSteps = (random: ReturnType<typeof randomFrom>, doings: readonly string[]): Step[] =>
  Array.from({ length: 6 }, (_, at) => ({
    doing: doings[random(doings.length)] ?? '',
    name: random(2) === 0 ? 'Mjölk' : 'Milk',
    amount: random(9) + 1,
    by: random(2) === 0 ? 'maja' : 'olle',
    minutes: at + 1,
  }))

const lateIn = ({ seen }: World, minutes: number) => ({
  change: { id: crypto.randomUUID(), made_at: later(minutes), seen },
})

const makeOlle = ({ deps, db, household_id }: Home): Someone => {
  const olle = makePerson(deps, 'Olle Ek')
  db.insert(member)
    .values({ household_id, account_id: olle.id, role: 'member', joined_at: later(0) })
    .run()

  return olle
}

interface Left {
  amount: number
  not_ticked: number
  is_marked: boolean
}

const expectNothingLost = async <In extends World>(
  doings: Record<string, Doing<In>>,
  {
    open,
    left,
    often = [],
    asMeant = (steps) => steps,
  }: {
    open: (is_merged: boolean, amounts: Record<Name, number>) => Promise<In>
    left: (world: In) => Promise<Left>
    often?: string[]
    asMeant?: (steps: Step[]) => Step[]
  },
) => {
  for (const seed of Array.from({ length: 40 }, (_, at) => at + 1)) {
    const random = randomFrom(seed)
    const steps = asMeant(randomSteps(random, [...Object.keys(doings), ...often]))
    const amounts = { Mjölk: random(9) + 1, Milk: random(9) + 1 }

    const after = async (is_merged: boolean) => {
      const world = await open(is_merged, amounts)
      const marks: boolean[] = []
      for (const step of steps) {
        await doings[step.doing]?.(world, step)
        marks.push((await left(world)).is_marked)
      }

      return { ...(await left(world)), was_marked: marks.includes(true) }
    }
    const [merged, apart] = [await after(true), await after(false)]
    const least = { amount: apart.amount, not_ticked: merged.was_marked ? 0 : apart.not_ticked }
    const most = merged.was_marked ? Infinity : apart.amount

    const said = JSON.stringify({ seed, steps, merged, apart })
    expect(merged.amount, said).toBeGreaterThanOrEqual(least.amount)
    expect(merged.amount, said).toBeLessThanOrEqual(most)
    expect(merged.not_ticked, said).toBeGreaterThanOrEqual(least.not_ticked)
  }
}

interface ListWorld extends World {
  need: (name: Name, more: number, meal?: string) => Promise<unknown>
}

const onListIn = (world: ListWorld, { name, minutes }: Step) => ({
  list_id: world.list_id,
  item_id: world.ids[name],
  ...lateIn(world, minutes),
})

const doingsOnList: Record<string, Doing<ListWorld>> = {
  tick: async (world, step) => world.ask(world[step.by], 'tick_item', onListIn(world, step)),
  untick: async (world, step) => world.ask(world[step.by], 'untick_item', onListIn(world, step)),
  remove: async (world, step) => world.ask(world[step.by], 'remove_item', onListIn(world, step)),
  'put off': async (world, step) => world.ask(world[step.by], 'put_off_item', onListIn(world, step)),
  'bring back': async (world, step) => world.ask(world[step.by], 'bring_back_item', onListIn(world, step)),
  write: async (world, step) =>
    world.ask(world[step.by], 'set_item_amount', { ...onListIn(world, step), ...litres(step.amount) }),
  comment: async (world, step) => {
    const { item_id, change } = onListIn(world, step)

    return world.ask(world[step.by], 'add_comment', { item_id, text: 'x', change })
  },
  buy: async (world, step) => {
    await world.ask(world[step.by], 'tick_item', onListIn(world, step))
    const { list_id, item_id, change } = onListIn(world, { ...step, minutes: step.minutes + 0.5 })

    return world.ask(world[step.by], 'clear_ticked', { list_id, item_ids: [item_id], change })
  },
  'need more': async ({ need }, { name, amount }) => need(name, amount),
  'need for another meal': async ({ need }, { amount, minutes }) => need('Mjölk', amount, `Meal ${minutes}`),
  'keep, knowing': async ({ ask, elin, items }) => {
    for (const { id, kept } of await items()) {
      if (kept !== null) await ask(elin, 'resolve_kept', { item_id: id, keep: true })
    }
  },
  'add, knowing': async ({ is_merged, add }, { amount }) =>
    add({ name: is_merged ? 'Mjölk' : 'Grädde', ...litres(amount) }),
}

const openListWorld = async (is_merged: boolean, own: Record<Name, number>): Promise<ListWorld> => {
  const home = openHome()
  const { ask, deps, elin, maja, list_id, add, itemCalled, merge } = home
  const app = makeApp(deps, elin, {
    rights: ['lists:write', 'pantry:write'],
    lists: 'every',
    households: 'every',
  })
  const needed = new Map<string, { name: Name; amount: number }>()
  const need = async (name: Name, more: number, meal = 'Meal') => {
    const key = `${meal}: ${name}`
    needed.set(key, { name, amount: (needed.get(key)?.amount ?? 0) + more })
    const needs = [...needed].map(([one, { amount, ...rest }]) => ({ key: one, ...rest, ...litres(amount) }))

    return ask(app, 'replace_needs', { list_id, needs })
  }
  await add({ name: 'Mjölk', ...litres(own.Mjölk) }, { name: 'Milk', ...litres(own.Milk) })
  await need('Mjölk', 2)
  await need('Milk', 3)
  const ids = { Mjölk: (await itemCalled('Mjölk')).id, Milk: (await itemCalled('Milk')).id }
  const { seen } = await ask(maja, 'get_list', { list_id })
  if (is_merged) await merge(['Mjölk', 'Milk'])

  return { ...home, olle: makeOlle(home), is_merged, ids, seen, need }
}

const litresIn = (all: readonly { amount: number | null }[]): number =>
  all.reduce((sum, { amount }) => sum + (amount ?? 0), 0)

const leftOnList = async ({ items }: ListWorld): Promise<Left> => {
  const all = await items()
  const isLeft = ({ name, ticks }: (typeof all)[number]) => name !== 'Grädde' && ticks.length === 0

  return {
    amount: litresIn(all.flatMap(({ to_buy }) => to_buy)),
    not_ticked: litresIn(all.filter(isLeft).flatMap(({ to_buy }) => to_buy)),
    is_marked: all.some(({ kept }) => kept !== null),
  }
}

const withoutNeedsAfterAmounts = (steps: Step[]): Step[] =>
  steps.map((step, at) =>
    step.doing.startsWith('need') && steps.slice(0, at).some(({ doing }) => doing === 'write')
      ? { ...step, doing: 'comment' }
      : step,
  )

it('loses nothing on a list while an app needs more and somebody who knew keeps and adds', async () => {
  await expectNothingLost(doingsOnList, {
    open: openListWorld,
    left: leftOnList,
    asMeant: withoutNeedsAfterAmounts,
  })
}, 60_000)

const inPantry = (world: World, { name, minutes }: Step) => ({
  thing_id: world.ids[name],
  ...lateIn(world, minutes),
})

const stockAs =
  (stock: (amount: number) => Pick<InputOf<'set_stock'>, 'level' | 'amount' | 'unit'>): Doing<World> =>
  async (world, step) =>
    world.ask(world[step.by], 'set_stock', { ...inPantry(world, step), ...nowhere, ...stock(step.amount) })

const doingsInPantry: Record<string, Doing<World>> = {
  count: stockAs((amount) => ({ level: 'some', ...litres(amount) })),
  'have plenty': stockAs(() => ({ level: 'plenty' })),
  'use up': async (world, step) =>
    world.ask(world[step.by], 'use_up', { ...inPantry(world, step), ...nowhere }),
  remove: async (world, step) => world.ask(world[step.by], 'remove_thing', inPantry(world, step)),
  restore: async (world, step) => world.ask(world[step.by], 'restore_thing', inPantry(world, step)),
  comment: async (world, step) =>
    world.ask(world[step.by], 'add_comment', { ...inPantry(world, step), text: 'x' }),
  'keep, knowing': async ({ ask, elin, things }) => {
    for (const { id, kept } of await things()) {
      if (kept !== null) await ask(elin, 'resolve_kept', { thing_id: id, keep: true })
    }
  },
  'restore, knowing': async ({ ask, db, elin, ids, is_merged, things }) => {
    if ((await things()).some(({ id }) => Object.values(ids).includes(id))) return
    const [last] = readThings(db, Object.values(ids)).toSorted(
      (one, other) => goneSince(other) - goneSince(one),
    )
    await ask(elin, 'restore_thing', { thing_id: is_merged ? ids.Mjölk : (last?.id ?? '') })
  },
  'put in, knowing': async ({ ask, add, elin, list_id, is_merged, items }, { amount }) => {
    await add({ name: is_merged ? 'Mjölk' : 'Grädde' })
    const bought = (await items()).map(({ id }) => ({ item_id: id, ...litres(amount) }))
    await ask(elin, 'put_away', { list_id, items: bought })
  },
}

const openPantryWorld = async (is_merged: boolean, own: Record<Name, number>): Promise<World> => {
  const home = openHome()
  const { ask, maja, household_id, have, mergeInPantry, thingCalled } = home
  await have({ name: 'Mjölk', stock: [litres(own.Mjölk)] }, { name: 'Milk', stock: [litres(own.Milk)] })
  const ids = { Mjölk: (await thingCalled('Mjölk')).id, Milk: (await thingCalled('Milk')).id }
  const { seen } = await ask(maja, 'get_pantry', { household_id })
  if (is_merged) await mergeInPantry(['Mjölk', 'Milk'])

  return { ...home, olle: makeOlle(home), is_merged, ids, seen }
}

const plenty = 1000

const leftInPantry = async ({ things }: World): Promise<Left> => {
  const all = await things()
  const stock = all.flatMap((one) => one.stock)
  const some = stock.filter(({ level }) => level === 'some').flatMap(({ amounts }) => amounts)

  return {
    amount: stock.some(({ level }) => level === 'plenty') ? plenty : litresIn(some),
    not_ticked: 0,
    is_marked: all.some(({ kept }) => kept !== null),
  }
}

it('loses nothing in the pantry while somebody who knew keeps, restores and puts in more', async () => {
  await expectNothingLost(doingsInPantry, {
    open: openPantryWorld,
    left: leftInPantry,
    often: ['remove', 'remove', 'remove', 'restore, knowing', 'restore, knowing'],
  })
}, 60_000)
