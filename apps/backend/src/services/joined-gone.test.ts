import { describe, expect, it } from 'vitest'

import type { Deps } from '../deps.ts'

import { member } from '../db/schema.ts'
import { only, openHome } from '../testing/home.ts'
import { makePerson } from '../testing/people.ts'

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

it('does not show that one was used up, when both had been removed and the rest has been counted since', async () => {
  const clock = { at: Date.now() }
  const { ask, elin, maja, idOf, late, left, mark, mergeInPantry } = await openPantry(names, {
    now: () => new Date(clock.at),
  })
  await mergeInPantry(['Mjölk', 'Milk'])
  await mergeInPantry(['Leche', 'Mjölk'])
  const mjolk = { thing_id: idOf('Mjölk') }
  await ask(elin, 'set_stock', { ...mjolk, ...nowhere, level: 'some', ...litres(90), ...late(1) })
  await ask(elin, 'remove_thing', { ...mjolk, ...late(2) })
  await ask(elin, 'remove_thing', { thing_id: idOf('Milk'), ...late(3) })
  clock.at += 240_000
  await ask(elin, 'set_stock', { thing_id: idOf('Leche'), ...nowhere, level: 'some', ...litres(7) })
  clock.at += 120_000
  await ask(maja, 'use_up', { ...mjolk, ...nowhere, ...late(5) })
  expect(await left()).toEqual({ nowhere: '7 l' })
  expect(await mark()).toBe(null)
})

it('does not use up what is brought back, when the other had been removed before it', async () => {
  const pantry = await openPantry()
  const { ask, elin, maja, idOf, late, left, mark, mergeInto } = pantry
  await mergeInto('Milk')
  const mjolk = { thing_id: idOf('Mjölk') }
  await ask(elin, 'set_stock', { ...mjolk, ...nowhere, level: 'some', ...litres(5), ...late(1) })
  await ask(elin, 'remove_thing', { ...mjolk, ...late(2) })
  await ask(maja, 'remove_thing', { thing_id: idOf('Milk'), ...late(3) })
  await ask(maja, 'use_up', { ...mjolk, ...nowhere, ...late(4) })
  await ask(elin, 'restore_thing', mjolk)
  expect(await left()).toEqual({ nowhere: '10 l' })
  expect(await mark()).toBe(null)
})

it('shows that one of two was used up again, when somebody had put more in between', async () => {
  const pantry = await openPantry()
  const { ask, elin, maja, idOf, late, left, list_id, mark, mergeInto, rowOf } = pantry
  await mergeInto('Milk')
  const milk = { thing_id: idOf('Milk'), ...nowhere }
  await ask(elin, 'use_up', { ...milk, ...late(1) })
  await ask(maja, 'put_away', { list_id, items: [{ item_id: rowOf('Milk'), ...litres(4) }], ...late(2) })
  expect(await left()).toEqual({ nowhere: '104 l' })
  expect(await mark()).toBe(null)

  await ask(elin, 'use_up', { ...milk, ...late(3) })
  expect(await left()).toEqual({ nowhere: '104 l' })
  expect(await mark()).toBe('Elin Ek used_up')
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

const openWithPlace = async (
  all: readonly Name[] = ['Mjölk', 'Milk'],
  there: readonly Name[] = ['Milk'],
  merged: readonly Name[] = all.slice(1),
  overrides: Partial<Deps> = {},
) => {
  const home = openHome(overrides)
  const { ask, elin, maja, household_id, list_id, add, have, items, mergeInPantry, place, stockOf, things } =
    home
  const place_id = await place('Kylen')
  await have(
    ...all.map((name) => ({
      name,
      stock: [{ ...(there.includes(name) ? { place_id } : {}), ...litres(amounts[name]) }],
    })),
  )
  await add(...all.map((name) => ({ name })))
  const found = await things()
  const rows = await items()
  const on = (name: Name) => ({ thing_id: only(found.filter((one) => one.name === name)).id })
  const { seen } = await ask(maja, 'get_pantry', { household_id })
  const late = lateSince(seen)
  for (const name of merged) await mergeInPantry(['Mjölk', name])
  const { seen: seen_merged } = await ask(maja, 'get_pantry', { household_id })

  return {
    ...home,
    late,
    on,
    place_id,
    seen_merged,
    commentOn: (name: Name, minutes: number) =>
      ask(elin, 'add_comment', { ...on(name), text: 'Lactose free', ...late(minutes) }),
    putAway: (name: Name, minutes: number) => {
      const { id: item_id } = only(rows.filter((one) => one.name === name))

      return ask(elin, 'put_away', { list_id, items: [{ item_id, ...litres(5) }], ...late(minutes) })
    },
    remove: (name: Name, minutes: number) => ask(maja, 'remove_thing', { ...on(name), ...late(minutes) }),
    removePlace: () => ask(elin, 'remove_place', { place_id }),
    left: async () => {
      const all_left = await things()

      return all_left.length === 0 ? null : stockOf(only(all_left)).nowhere
    },
    mark: async () => only(await things()).kept?.removal.by.name ?? null,
  }
}

type WithPlace = Awaited<ReturnType<typeof openWithPlace>>

it.each<[string, string, (home: WithPlace) => Promise<unknown>]>([
  ['writes a comment', '110 l', async ({ commentOn }) => commentOn('Milk', 3)],
  ['puts it away', '115 l', async ({ putAway }) => putAway('Milk', 3)],
])('brings back what was in a place that is gone, when somebody %s', async (_, expected, change) => {
  const home = await openWithPlace()
  await home.remove('Milk', 1)
  await home.removePlace()
  expect(await home.left()).toBe('100 l')

  await change(home)
  expect(await home.left()).toBe(expected)
  expect(await home.mark()).toBe('Maja Ek')
})

it.each<[string, string, Name[], (home: WithPlace) => Promise<unknown>]>([
  ['the one that was there is put away', '15 l', ['Milk'], async ({ putAway }) => putAway('Milk', 4)],
  [
    'both were there and one is put away',
    '105 l',
    ['Mjölk', 'Milk'],
    async ({ putAway }) => putAway('Mjölk', 4),
  ],
  [
    'both get a comment',
    '110 l',
    ['Mjölk', 'Milk'],
    async ({ commentOn }) => {
      await commentOn('Milk', 4)
      await commentOn('Mjölk', 5)
    },
  ],
  [
    'it is brought back by somebody who knew, before it is put away',
    '15 l',
    ['Milk'],
    async ({ ask, elin, on, putAway }) => {
      await ask(elin, 'restore_thing', on('Mjölk'))
      await putAway('Milk', 4)
    },
  ],
])(
  'counts once what was in a place that is gone, when both were removed and %s',
  async (_, expected, there, change) => {
    const home = await openWithPlace(['Mjölk', 'Milk'], there)
    await home.remove('Mjölk', 1)
    await home.remove('Milk', 2)
    await home.removePlace()
    expect(await home.left()).toBe(null)

    await change(home)
    expect(await home.left()).toBe(expected)
  },
)

it('counts once what each of three had in a place that is gone, when all are brought back', async () => {
  const { commentOn, left, remove, removePlace } = await openWithPlace(names, ['Milk', 'Leche'])
  await remove('Mjölk', 1)
  await remove('Leche', 2)
  await remove('Milk', 3)
  await removePlace()
  await commentOn('Leche', 4)
  expect(await left()).toBe('1 l')
  await commentOn('Milk', 5)
  expect(await left()).toBe('11 l')
  await commentOn('Mjölk', 6)
  expect(await left()).toBe('111 l')
})

it.each<[string, string, (home: WithPlace) => Promise<unknown>]>([
  [
    'moved everything from it',
    '110 l',
    async ({ ask, elin, on, place_id, remove }) => {
      await ask(elin, 'move_stock', { ...on('Mjölk'), from_place_id: place_id, to_place_id: null })
      await remove('Milk', 1)
    },
  ],
  [
    'counted what was in it',
    '103 l',
    async ({ ask, elin, on, place_id, remove }) => {
      await remove('Milk', 1)
      await ask(elin, 'set_stock', { ...on('Mjölk'), place_id, level: 'some', ...litres(3) })
    },
  ],
  [
    'used up what was in it',
    '100 l',
    async ({ ask, elin, on, place_id, remove }) => {
      await ask(elin, 'use_up', { ...on('Mjölk'), place_id })
      await remove('Milk', 1)
    },
  ],
])(
  'does not bring back what was in a place that is gone, when somebody who knew %s',
  async (_, expected, change) => {
    const home = await openWithPlace()
    await change(home)
    await home.removePlace()
    expect(await home.left()).toBe(expected)

    await home.commentOn('Milk', 2)
    expect(await home.left()).toBe(expected)
  },
)

it('does not bring back what one of three had in a place that is gone, when somebody who knew counted it', async () => {
  const { ask, commentOn, elin, left, on, place_id, remove, removePlace } = await openWithPlace(names, [
    'Milk',
    'Leche',
  ])
  await remove('Milk', 1)
  await ask(elin, 'set_stock', { ...on('Mjölk'), place_id, level: 'some', ...litres(3) })
  await removePlace()
  await commentOn('Milk', 2)
  expect(await left()).toBe('103 l')
})

it('keeps what somebody who knew put in a place, when it is gone and one of the two comes back', async () => {
  const { add, ask, commentOn, elin, itemCalled, left, list_id, on, place_id, putAway, remove, removePlace } =
    await openWithPlace()
  await remove('Mjölk', 1)
  await remove('Milk', 2)
  await ask(elin, 'restore_thing', on('Mjölk'))
  await add({ name: 'Mjölk' })
  const { id: item_id } = await itemCalled('Mjölk')
  await ask(elin, 'put_away', { list_id, items: [{ item_id, place_id, ...litres(7) }] })
  await removePlace()
  expect(await left()).toBe('17 l')

  await putAway('Milk', 3)
  expect(await left()).toBe('22 l')
  await commentOn('Mjölk', 4)
  expect(await left()).toBe('122 l')
})

it.each<[string, Name, Name]>([
  ['into another', 'Leche', 'Mjölk'],
  ['with another', 'Mjölk', 'Leche'],
])(
  'counts once what was in a place that is gone, when what was brought back is merged %s',
  async (_, one, other) => {
    const { ask, commentOn, elin, left, mergeInPantry, on, remove, removePlace } = await openWithPlace(
      names,
      ['Milk'],
      ['Milk'],
    )
    await remove('Mjölk', 1)
    await remove('Milk', 2)
    await ask(elin, 'restore_thing', on('Mjölk'))
    await mergeInPantry([one, other])
    await removePlace()
    expect(await left()).toBe('11 l')

    await commentOn('Mjölk', 3)
    expect(await left()).toBe('111 l')
  },
)

describe.each<[string, (home: WithPlace, clock: { at: number }) => Promise<unknown>]>([
  ['a place has been taken away', async ({ removePlace }) => removePlace()],
  [
    'somebody who had not seen that has put in more',
    async ({ add, ask, itemCalled, list_id, maja, seen_merged }, clock) => {
      await add({ name: 'Mjölk' })
      const { id: item_id } = await itemCalled('Mjölk')
      const made_at = new Date(clock.at).toISOString()
      const change = { id: crypto.randomUUID(), made_at, seen: seen_merged }
      await ask(maja, 'put_away', { list_id, items: [{ item_id, ...litres(10) }], change })
    },
  ],
])('what somebody who knew has used up, when %s', (_, putMore) => {
  const usedUp = async () => {
    const clock = { at: Date.now() }
    const home = await openWithPlace(['Mjölk', 'Milk'], ['Milk'], ['Milk'], {
      now: () => new Date(clock.at),
    })
    const { ask, db, deps, elin, household_id, late, left, on } = home
    const olle = makePerson(deps, 'Olle Ek')
    db.insert(member)
      .values({ household_id, account_id: olle.id, role: 'member', joined_at: later(0) })
      .run()
    await ask(elin, 'set_stock', { ...on('Milk'), ...nowhere, level: 'some', ...litres(1), ...late(1) })
    clock.at += 180_000
    await ask(olle, 'use_up', { ...on('Mjölk'), ...nowhere })
    expect(await left()).toBe('out')

    clock.at += 60_000
    await putMore(home, clock)
    expect(await left()).toBe('10 l')

    return home
  }

  it.each<[string, string, (home: WithPlace) => Promise<unknown>]>([
    ['puts it away', '15 l', async ({ putAway }) => putAway('Milk', 5)],
    [
      'counts it',
      '10 l',
      async ({ ask, elin, late, on }) =>
        ask(elin, 'set_stock', { ...on('Milk'), ...nowhere, level: 'some', ...litres(3), ...late(5) }),
    ],
    [
      'uses it up',
      '10 l',
      async ({ ask, elin, late, on }) => ask(elin, 'use_up', { ...on('Milk'), ...nowhere, ...late(5) }),
    ],
    [
      'moves it',
      '10 l',
      async ({ ask, elin, late, on, place }) => {
        const to_place_id = await place('Skafferi')
        await ask(elin, 'move_stock', { ...on('Milk'), from_place_id: null, to_place_id, ...late(5) })
      },
    ],
  ])('does not come back, when somebody who did not know %s', async (__, expected, change) => {
    const home = await usedUp()
    await change(home)
    expect(await home.left()).toBe(expected)
    expect(await home.mark()).toBe(null)
  })

  it('is there with the mark but for the one that somebody had used up, who also counted the other', async () => {
    const { ask, elin, late, left, mark, on } = await usedUp()
    await ask(elin, 'use_up', { ...on('Milk'), ...nowhere, ...late(1.5) })
    expect(await left()).toBe('10 l')

    await ask(elin, 'set_stock', { ...on('Mjölk'), ...nowhere, level: 'some', ...litres(50), ...late(2) })
    expect(await left()).toBe('60 l')
    expect(await mark()).toBe('Olle Ek')
  })

  it('is there with the mark, when somebody had counted one of the two before that', async () => {
    const { ask, elin, late, left, mark, on } = await usedUp()
    await ask(elin, 'set_stock', { ...on('Milk'), ...nowhere, level: 'some', ...litres(3), ...late(2) })
    expect(await left()).toBe('113 l')
    expect(await mark()).toBe('Olle Ek')
  })
})

it('keeps what somebody had counted in a place, when the place is taken away', async () => {
  const { ask, elin, late, left, mark, on, place_id, remove, removePlace } = await openWithPlace()
  await ask(elin, 'set_stock', { ...on('Milk'), place_id, level: 'some', ...litres(20), ...late(1) })
  await remove('Milk', 2)
  await removePlace()
  expect(await left()).toBe('120 l')
  expect(await mark()).toBe('Maja Ek')
})

it('has no mark for a place that is gone', async () => {
  const { ask, elin, maja, late, left, mark, on, place_id, removePlace } = await openWithPlace()
  const milk = { ...on('Milk'), place_id }
  await ask(elin, 'set_stock', { ...milk, level: 'some', ...litres(20), ...late(1) })
  await ask(maja, 'use_up', { ...milk, ...late(2) })
  await ask(elin, 'remove_thing', { ...on('Milk'), ...late(3) })
  await removePlace()
  await ask(elin, 'restore_thing', { ...on('Milk'), ...late(4) })
  expect(await mark()).toBe(null)
  expect(await left()).toBe('120 l')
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
