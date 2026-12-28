import type { InputOf } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import { openHouse, whoMay } from '../testing/house.ts'

type NewThings = InputOf<'add_things'>['things']

const openHome = async (...things: NewThings) => {
  const clock = { at: Date.parse('2026-12-28T12:00:00.000Z') }
  const house = openHouse({ now: () => new Date(clock.at) })
  const wait = (seconds: number) => {
    clock.at += seconds * 1000

    return new Date(clock.at).toISOString()
  }
  const { ask, elin, nils, list_id, household_id } = house
  const add = (...items: InputOf<'add_items'>['items']) => ask(elin, 'add_items', { list_id, items })
  const written = (lang: NonNullable<InputOf<'update_list'>['lang']>) =>
    ask(elin, 'update_list', { list_id, lang })
  const itemsFor = async (who = elin) => (await ask(who, 'get_list', { list_id })).items
  const named = async (who = elin) => (await itemsFor(who)).map(({ name, name_here }) => [name, name_here])
  const inPantry = async () => (await ask(elin, 'get_pantry', { household_id })).things
  const thingCalled = async (name: string) => {
    const found = (await inPantry()).find((one) => one.name === name)
    if (found === undefined) throw new Error(`${name} is not in the pantry`)

    return found
  }
  const call = async (name: string, lang_names: InputOf<'update_thing'>['lang_names'], more: object = {}) =>
    ask(elin, 'update_thing', { thing_id: (await thingCalled(name)).id, lang_names, ...more })
  if (things.length > 0) await ask(elin, 'add_things', { household_id, things })

  return { ...house, wait, nils, add, written, itemsFor, named, inPantry, thingCalled, call }
}

const MILK = { name: 'Mjölk', lang_names: [{ lang: 'en' as const, name: 'Milk' }] }

describe('what a thing is called in other languages', () => {
  it('is saved for each language, and an empty name takes it away', async () => {
    const { call, thingCalled } = await openHome({ ...MILK, other_names: ['Lättmjölk'] })
    await call('Mjölk', [{ lang: 'sv', name: 'Mellanmjölk' }])

    expect(await thingCalled('Mjölk')).toMatchObject({
      other_names: ['Lättmjölk'],
      lang_names: [
        { lang: 'en', name: 'Milk' },
        { lang: 'sv', name: 'Mellanmjölk' },
      ],
    })

    await call('Mjölk', [{ lang: 'en', name: '' }])

    expect(await thingCalled('Mjölk')).toMatchObject({
      other_names: ['Lättmjölk'],
      lang_names: [{ lang: 'sv', name: 'Mellanmjölk' }],
    })
  })

  it('is a name that the thing is found by', async () => {
    const { ask, elin, household_id, list_id, add, inPantry, itemsFor } = await openHome(MILK)
    const { id } = (await inPantry())[0] ?? {}
    await ask(elin, 'add_things', { household_id, things: [{ name: 'milk' }] })
    await add({ name: 'MILK' })
    const { suggestions } = await ask(elin, 'suggest_things', { list_id, q: 'mil' })
    const { things } = await ask(elin, 'find_things', { household_id, q: 'milk' })

    expect(await inPantry()).toHaveLength(1)
    expect((await itemsFor())[0]?.thing_id).toBe(id)
    expect(suggestions.map(({ thing_id }) => thing_id)).toEqual([id])
    expect(things.map((one) => one.id)).toEqual([id])
  })

  it('ties what is on a list to the thing when it is given', async () => {
    const { call, add, itemsFor, thingCalled } = await openHome({ name: 'Mjölk' })
    await add({ name: 'Milk' })
    expect((await itemsFor())[0]?.thing_id).toBeNull()

    await call('Mjölk', MILK.lang_names)

    expect((await itemsFor())[0]?.thing_id).toBe((await thingCalled('Mjölk')).id)
  })
})

describe('a list in a language', () => {
  it('may be chosen by everyone on the list', async () => {
    expect(await whoMay('update_list', ({ list_id }) => ({ list_id, lang: 'en' }))).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'yes',
      stranger: 'not_found',
    })
  })

  it('shows things by their name in it, also to guests, and keeps what was written', async () => {
    const { add, written, named, nils, ask, elin, list_id } = await openHome(MILK, { name: 'Te' })
    await add({ name: 'mjölk' }, { name: 'Te' }, { name: 'Något' })
    expect(await named()).toEqual([
      ['mjölk', undefined],
      ['Te', undefined],
      ['Något', undefined],
    ])

    expect(await written('en')).toMatchObject({ lang: 'en' })
    const english = [
      ['mjölk', 'Milk'],
      ['Te', undefined],
      ['Något', undefined],
    ]
    expect(await named()).toEqual(english)
    expect(await named(nils)).toEqual(english)
    const [first] = (await ask(elin, 'get_list', { list_id })).items
    await ask(elin, 'tick_item', { list_id, item_id: first?.id ?? '' })
    expect((await ask(nils, 'get_list', { list_id })).list.latest).toMatchObject({
      did: 'ticked',
      name: 'Milk',
    })

    await written('as_written')
    expect((await named())[0]).toEqual(['mjölk', undefined])
  })

  it('suggests things by their name in it', async () => {
    const { ask, elin, list_id, add, written } = await openHome(MILK, { name: 'Mjöl' })
    await written('en')
    const suggested = async () =>
      (await ask(elin, 'suggest_things', { list_id, q: 'mjö' })).suggestions.map(({ name }) => name)

    expect(await suggested()).toEqual(['Milk', 'Mjöl'])
    await add({ name: 'mjölk' })
    expect((await suggested()).toSorted()).toEqual(['Milk', 'Mjöl'])
  })

  it('does not show the name of a thing that is removed, or that the item is no longer', async () => {
    const { ask, elin, list_id, add, written, named, thingCalled, itemsFor } = await openHome(MILK)
    await written('en')
    await add({ name: 'mjölk' })
    const { id: thing_id } = await thingCalled('Mjölk')
    await ask(elin, 'remove_thing', { thing_id })
    expect(await named()).toEqual([['mjölk', undefined]])

    await ask(elin, 'restore_thing', { thing_id })
    expect(await named()).toEqual([['mjölk', 'Milk']])

    await ask(elin, 'update_item', { list_id, item_id: (await itemsFor())[0]?.id ?? '', name: 'Havredryck' })
    expect(await named()).toEqual([['Havredryck', undefined]])
  })

  it('tells everyone when what they see is called something else', async () => {
    const { add, written, call, itemsFor, changesDuring, list_id } = await openHome(
      { name: 'Mjölk' },
      { name: 'Te' },
    )
    await add({ name: 'mjölk' }, { name: 'te' })
    const [milk] = await itemsFor()
    const itemsChanged = async (act: () => Promise<unknown>) =>
      (await changesDuring(act)).filter(({ kind }) => kind === 'item').map(({ object_id }) => object_id)

    expect(await itemsChanged(() => call('Mjölk', MILK.lang_names))).toEqual([])
    expect(await itemsChanged(() => written('en'))).toEqual([milk?.id])
    expect(await itemsChanged(() => written('en'))).toEqual([])
    expect(await itemsChanged(() => call('Mjölk', [{ lang: 'en', name: 'Whole milk' }]))).toEqual([milk?.id])
    expect(await itemsChanged(() => call('Mjölk', undefined, { note: 'Ekologisk' }))).toEqual([])
    expect(
      (await changesDuring(() => written('sv'))).map(({ kind, object_id }) => [kind, object_id]),
    ).toEqual([
      ['item', milk?.id],
      ['list', list_id],
    ])
  })
})

const inEnglish = (name: string) => [{ lang: 'en' as const, name }]

describe('a name that is replaced', () => {
  it('takes what is on the lists along, whoever wrote it', async () => {
    const { call, add, written, named } = await openHome({ name: 'Mjölk', lang_names: inEnglish('Mlik') })
    await written('en')
    await add({ name: 'Mlik' })
    await call('Mjölk', inEnglish('Milk'))
    expect(await named()).toEqual([['Mlik', 'Milk']])

    await call('Mjölk', inEnglish('Whole milk'))
    expect(await named()).toEqual([['Mlik', 'Whole milk']])

    await written('sv')
    expect(await named()).toEqual([['Mlik', 'Mjölk']])

    await written('as_written')
    expect(await named()).toEqual([['Mlik', undefined]])
  })

  it('does so when it was the main name, and when no other name came', async () => {
    const { call, add, written, named } = await openHome(MILK)
    await written('en')
    await add({ name: 'Mjölk' })
    await call('Mjölk', undefined, { name: 'Mellanmjölk' })
    expect(await named()).toEqual([['Mjölk', 'Milk']])

    await call('Mellanmjölk', inEnglish(''))
    expect(await named()).toEqual([['Mjölk', 'Mellanmjölk']])
  })

  it('still leads to the row where it was written, and to something new when that is gone', async () => {
    const { ask, elin, list_id, call, add, written, named, itemsFor } = await openHome({ name: 'Mjölk' })
    await written('sv')
    await add({ name: 'Mjölk', amount: 1, unit: 'l' })
    await call('Mjölk', undefined, { name: 'Lättmjölk' })
    await add({ name: 'mjölk', amount: 2, unit: 'l' })
    expect(await itemsFor()).toMatchObject([{ name_here: 'Lättmjölk', total: [{ amount: 3, unit: 'l' }] }])

    await ask(elin, 'remove_item', { list_id, item_id: (await itemsFor())[0]?.id ?? '' })
    await add({ name: 'Mjölk' })
    expect(await named()).toEqual([['Mjölk', undefined]])
    expect((await itemsFor())[0]?.thing_id).toBeNull()
  })

  it('is not what the thing is found by any longer', async () => {
    const { call, add, written, itemsFor } = await openHome({
      name: 'Mjölk',
      lang_names: inEnglish('Oat milk'),
    })
    await call('Mjölk', inEnglish('Milk'))
    await written('en')
    await add({ name: 'Oat milk' })

    expect(await itemsFor()).toMatchObject([{ name: 'Oat milk', thing_id: null }])
  })

  it('can be written on a row by someone who wants just that', async () => {
    const { ask, elin, list_id, call, add, written, itemsFor, named } = await openHome(MILK)
    await written('en')
    await add({ name: 'Milk' })
    await call('Mjölk', inEnglish('Whole milk'))
    const item_id = (await itemsFor())[0]?.id ?? ''
    await ask(elin, 'tick_item', { list_id, item_id })
    expect(await named()).toEqual([['Milk', 'Whole milk']])

    await ask(elin, 'update_item', { list_id, item_id, name: 'Milk' })
    expect(await named()).toEqual([['Milk', undefined]])
  })

  it.each([
    ['before', true],
    ['after', false],
  ])(
    'stays with the thing when it is written without knowing of the new one, which came %s',
    async (_, is_before) => {
      const { ask, elin, maja, list_id, call, add, written, itemsFor, wait } = await openHome(MILK)
      await written('en')
      await add({ name: 'Mjölk' })
      const { items, seen } = await ask(maja, 'get_list', { list_id })
      const [item] = items
      const change = () => ({ change: { id: crypto.randomUUID(), made_at: wait(1), seen } })
      const [elins, majas] = [change(), change()]
      const renamed = () => call('Mjölk', inEnglish('Whole milk'), elins)
      const wrote = () =>
        ask(maja, 'update_item', { list_id, item_id: item?.id ?? '', name: 'Milk', ...majas })
      if (is_before) await renamed()
      await wrote()
      if (!is_before) await renamed()

      expect(await itemsFor()).toMatchObject([
        { name: 'Milk', name_here: 'Whole milk', thing_id: item?.thing_id },
      ])
      await ask(elin, 'update_item', { list_id, item_id: item?.id ?? '', name: 'Milk' })
      expect(await itemsFor()).toMatchObject([{ name: 'Milk', thing_id: null }])
    },
  )

  it.each([
    ['last', true],
    ['first', false],
  ])('is the same when two people remember one each, and the later comes %s', async (_, is_in_order) => {
    const home = await openHome({ name: 'Mjölk' })
    const { ask, elin, maja, list_id, household_id, add, written, itemsFor, thingCalled, wait } = home
    await written('en')
    await add({ name: 'Mjölk' })
    const other_list = { list_id: (await ask(elin, 'create_list', { name: 'Kalas', household_id })).list.id }
    await ask(elin, 'update_list', { ...other_list, lang: 'en' })
    await ask(elin, 'add_items', { ...other_list, items: [{ name: 'Mjölk' }] })
    const [item] = await itemsFor()
    const { items, seen } = await ask(elin, 'get_list', other_list)
    const [other_item] = items
    const thing_id = (await thingCalled('Mjölk')).id
    const first = { who: maja, name: 'Milk', on: { list_id, item_id: item?.id ?? '' }, made_at: wait(1) }
    const last = {
      who: elin,
      name: 'Whole milk',
      on: { ...other_list, item_id: other_item?.id ?? '' },
      made_at: wait(1),
    }
    wait(1)
    for (const { who, name, on, made_at } of is_in_order ? [first, last] : [last, first]) {
      const change = () => ({ change: { id: crypto.randomUUID(), made_at, seen } })
      await ask(who, 'update_thing', { thing_id, lang_names: inEnglish(name), ...change() })
      await ask(who, 'update_item', { ...on, name, ...change() })
    }

    expect(await itemsFor()).toMatchObject([{ name: 'Milk', name_here: 'Whole milk', thing_id }])
    expect((await ask(elin, 'get_list', other_list)).items).toMatchObject([{ name: 'Whole milk', thing_id }])
  })
})

describe('merging with names in other languages', () => {
  it('keeps those of both things, and the main one’s where they had the same language', async () => {
    const { ask, elin, thingCalled, inPantry } = await openHome(
      { name: 'Mjölk', lang_names: [{ lang: 'en', name: 'Whole milk' }] },
      {
        name: 'Milch',
        other_names: ['Kuhmilch'],
        lang_names: [
          { lang: 'en', name: 'Milk' },
          { lang: 'sv', name: 'Mellanmjölk' },
        ],
      },
    )
    const [thing_id, other_id] = [(await thingCalled('Mjölk')).id, (await thingCalled('Milch')).id]
    await ask(elin, 'merge_things', { thing_id, other_id })

    const things = await inPantry()
    expect(things).toHaveLength(1)
    expect(things[0]).toMatchObject({
      name: 'Mjölk',
      other_names: ['Milch', 'Kuhmilch', 'Milk'],
      lang_names: [
        { lang: 'en', name: 'Whole milk' },
        { lang: 'sv', name: 'Mellanmjölk' },
      ],
    })
  })

  it('remembers the name that was kept as the one in the language of the list', async () => {
    const { ask, elin, list_id, add, written, itemsFor, named, thingCalled } = await openHome({
      name: 'Mjölk',
    })
    await written('en')
    await add({ name: 'Milk' }, { name: 'Mjölk' })
    const [milk, mjolk] = await itemsFor()
    const both = { list_id, item_id: milk?.id ?? '', other_id: mjolk?.id ?? '' }
    await ask(elin, 'merge_items', { ...both, in_pantry_too: true })

    expect(await thingCalled('Mjölk')).toMatchObject({ other_names: [], ...MILK })
    expect(await named()).toEqual([['Milk', undefined]])
  })

  it('leaves what the thing is called in the language alone when it is known by the name already', async () => {
    const { ask, elin, list_id, add, written, itemsFor, named, thingCalled } = await openHome({
      name: 'Mjölk',
      other_names: ['Lättmjölk'],
    })
    await written('en')
    await add({ name: 'Lättmjölk' }, { name: 'Light milk' })
    const [kept, gone] = await itemsFor()
    const both = { list_id, item_id: kept?.id ?? '', other_id: gone?.id ?? '' }
    await ask(elin, 'merge_items', { ...both, in_pantry_too: true })

    expect(await thingCalled('Mjölk')).toMatchObject({
      other_names: ['Lättmjölk', 'Light milk'],
      lang_names: [],
    })
    expect(await named()).toEqual([['Lättmjölk', undefined]])
  })

  it('knows in which language a name was that did not become the one of both', async () => {
    const { ask, elin, add, written, named, thingCalled } = await openHome(MILK, {
      name: 'Standardmjölk',
      lang_names: inEnglish('Whole milk'),
    })
    await written('en')
    await add({ name: 'Whole milk' })
    const [thing_id, other_id] = [(await thingCalled('Mjölk')).id, (await thingCalled('Standardmjölk')).id]
    await ask(elin, 'merge_things', { thing_id, other_id })

    expect((await thingCalled('Mjölk')).former_names).toEqual([
      { name: 'Standardmjölk' },
      { lang: 'en', name: 'Whole milk' },
    ])
    expect(await named()).toEqual([['Whole milk', undefined]])
    await written('sv')
    expect(await named()).toEqual([['Whole milk', 'Mjölk']])
  })
})
