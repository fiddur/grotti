import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { place } from '../db/schema.ts'
import { makeByggvir } from '../testing/byggvir.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp, makeList } from '../testing/people.ts'
import { newId } from '../tokens.ts'
import { finishConnecting } from './recipe-sources.ts'

const porridge = {
  title: 'Risgrynsgröt i slökokare',
  servings: 8,
  ingredients: [
    'Till gröten',
    { food: 'mjölk', amount: 1, unit: 'l' },
    { food: 'rundkornigt ris (grötris)', amount: 3, amount_max: 3.5, unit: 'dl', g_per_dl: 85 },
    { food: 'vatten', amount: 3, unit: 'dl' },
    { food: 'kanelstång' },
    { food: 'smör', amount: 1, unit: 'msk' },
    { food: 'lagerblad', amount: 2 },
  ],
}

const open = async () => {
  const byggvir = makeByggvir()
  const house = openHouse({ ask_outside: byggvir.ask_outside })
  const { ask, deps, db, elin, household_id, list_id } = house
  const fridge = newId()
  db.insert(place).values({ id: fridge, household_id, name: 'Kylskåpet', room: 'Köket', position: 0 }).run()

  const connect = async (someone: Someone) => {
    const { url } = await ask(someone, 'connect_recipe_source', { address: byggvir.address })
    const { searchParams } = new URL(byggvir.approve(url), 'http://localhost')
    const [state = '', code, iss] = ['state', 'code', 'iss'].map(
      (name) => searchParams.get(name) ?? undefined,
    )
    await finishConnecting(deps, { state, code, iss }, someone.id, deps.now())
    const { sources } = await ask(someone, 'list_recipe_sources', {})

    return sources[0]?.id ?? ''
  }
  const recipe = byggvir.add(porridge)
  const stock = (name: string, amount: number | null, unit: string | null, more: object = {}) => ({
    name,
    ...more,
    stock: [
      {
        place_id: fridge,
        level: 'some' as const,
        ...(amount === null ? {} : { amount, unit: unit ?? undefined }),
      },
    ],
  })
  await ask(elin, 'add_things', {
    household_id,
    things: [
      stock('Mjölk', 3, 'dl'),
      stock('Grötris', 1, 'kg', { other_names: ['rundkornigt ris'], grams_per_dl: 85 }),
      stock('Kanelstänger', null, null, { other_names: ['kanelstång'] }),
      { name: 'Vatten' },
      stock('Smör', 250, 'g'),
    ],
  })
  const { things } = await ask(elin, 'get_pantry', { household_id })
  const water = things.find(({ name }) => name === 'Vatten')?.id ?? ''
  await ask(elin, 'update_thing', { thing_id: water, always_at_home: true })

  const partsOn = async (someone: Someone, on = list_id) =>
    (await ask(someone, 'get_list', { list_id: on })).items
      .toSorted((one, other) => one.name.localeCompare(other.name, 'sv'))
      .map(({ name, total, parts }) => ({ name, total, urls: parts.map(({ url }) => url) }))

  return { ...house, byggvir, recipe, connect, partsOn, source_id: await connect(elin) }
}

type Opened = Awaited<ReturnType<typeof open>>

const which = ({ source_id, recipe }: Opened) => ({ source_id, recipe_id: recipe.id })

const RECIPE = 'https://byggvir.example.org/r/risgrynsgr%C3%B6t%20i%20sl%C3%B6kokare'

describe('comparing a recipe with the pantry', () => {
  it('tells what is enough, short, there, missing and always there', async () => {
    const opened = await open()
    const { ask, elin, household_id } = opened
    const { ingredients } = await ask(elin, 'compare_ingredients', { household_id, ...which(opened) })

    expect(ingredients.map(({ name, state, to_buy }) => [name, state, to_buy])).toEqual([
      ['mjölk', 'short', { amount: 0.7, unit: 'l' }],
      ['rundkornigt ris (grötris)', 'enough', null],
      ['vatten', 'always', null],
      ['kanelstång', 'some', null],
      ['smör', 'some', null],
      ['lagerblad', 'missing', { amount: 2, unit: null }],
    ])
    expect(ingredients[0]).toMatchObject({
      needed: { amount: 1, unit: 'l' },
      at_home: [{ amount: 3, unit: 'dl' }],
      places: ['Kylskåpet'],
    })
    expect(ingredients[1]?.needed).toEqual({ amount: 3.5, unit: 'dl' })
  })

  it('follows the servings', async () => {
    const opened = await open()
    const { ask, elin, household_id } = opened
    const { ingredients } = await ask(elin, 'compare_ingredients', {
      household_id,
      ...which(opened),
      servings: 2,
    })

    expect(ingredients[0]).toMatchObject({ needed: { amount: 0.25, unit: 'l' }, state: 'enough' })
  })

  it('takes plain ingredients too, and shares what is at home between rows of the same thing', async () => {
    const { ask, elin, household_id } = await open()
    const { ingredients } = await ask(elin, 'compare_ingredients', {
      household_id,
      ingredients: [
        { name: 'Mjölk', amount: 2, unit: 'dl' },
        { name: 'mjölk', amount: 2, unit: 'dl' },
        { name: 'mjölk', amount: 5, unit: 'dl' },
        { name: 'ris', note: 'grötris, sköljt', amount: 100, unit: 'g' },
        { name: 'saffran' },
      ],
    })

    expect(ingredients.map(({ id, state, to_buy }) => [id, state, to_buy])).toEqual([
      ['1', 'enough', null],
      ['2', 'short', { amount: 1, unit: 'dl' }],
      ['3', 'short', { amount: 5, unit: 'dl' }],
      ['4', 'enough', null],
      ['5', 'missing', null],
    ])
  })

  it('takes a note for a name only when it says which kind it is', async () => {
    const { ask, elin, household_id } = await open()
    await ask(elin, 'add_things', {
      household_id,
      things: ['Saft', 'Vispgrädde', 'Standardmjölk'].map((name) => ({ name })),
    })
    const { ingredients } = await ask(elin, 'compare_ingredients', {
      household_id,
      ingredients: [
        { name: 'citron', note: 'saft' },
        { name: 'citron (saft)' },
        { name: 'grädde', note: 'kall, vispgrädde' },
        { name: 'grädde, vispad (vispgrädde)' },
        { name: 'mjölk 3%', note: 'standardmjölk' },
        { name: '(3 dl)', note: 'saft' },
      ],
    })

    expect(ingredients.map(({ thing_id }) => thing_id !== null)).toEqual([
      false,
      false,
      true,
      true,
      true,
      false,
    ])
  })

  it('goes by the name of a thing before the other names of another', async () => {
    const { ask, elin, household_id } = await open()
    await ask(elin, 'add_things', { household_id, things: [{ name: 'Ris', other_names: ['jasminris'] }] })
    await ask(elin, 'add_things', { household_id, things: [{ name: 'Basmati' }] })
    const before = await ask(elin, 'get_pantry', { household_id })
    const basmati = before.things.find(({ name }) => name === 'Basmati')?.id ?? ''
    await ask(elin, 'update_thing', { thing_id: basmati, other_names: ['ris'] })
    const { things } = await ask(elin, 'get_pantry', { household_id })
    expect(things.find(({ id }) => id === basmati)?.other_names).toEqual(['ris'])
    const { ingredients } = await ask(elin, 'compare_ingredients', {
      household_id,
      ingredients: [{ name: 'ris', note: 'grötris' }, { name: 'Jasminris' }],
    })
    const rice = things.find(({ name }) => name === 'Ris')?.id

    expect(ingredients.map(({ thing_id }) => thing_id)).toEqual([rice, rice])
  })

  it('manages a long note and a big batch, and refuses a recipe without an end', async () => {
    const opened = await open()
    const { ask, answerTo, elin, household_id, byggvir, source_id } = opened
    const long = byggvir.add({
      title: 'Lång',
      servings: 1500,
      ingredients: [{ food: 'mjölk', amount: 1500, unit: 'g', note: 'mjölk,'.repeat(100_000) }],
    })
    const { ingredients } = await ask(elin, 'compare_ingredients', {
      household_id,
      source_id,
      recipe_id: long.id,
      servings: 1501,
    })
    expect(ingredients[0]?.needed).toEqual({ amount: 1501, unit: 'g' })

    const endless = byggvir.add({ title: 'Oändlig', ingredients: Array.from({ length: 301 }, () => 'Rad') })
    const input = { household_id, source_id, recipe_id: endless.id }
    expect(await answerTo(elin, 'compare_ingredients', input)).toBe('other_server_failed')
  })

  it('is for those in the household, and needs the right to recipes for a recipe', async () => {
    const opened = await open()
    const { answerTo, deps, elin, maja, nils, sten, household_id } = opened
    const plain = { household_id, ingredients: [{ name: 'Mjölk' }] }

    expect(await answerTo(elin, 'compare_ingredients', plain)).toBe('yes')
    expect(await answerTo(maja, 'compare_ingredients', plain)).toBe('yes')
    expect(await answerTo(nils, 'compare_ingredients', plain)).toBe('not_found')
    expect(await answerTo(sten, 'compare_ingredients', plain)).toBe('not_found')
    const app = makeApp(deps, elin, { rights: ['pantry:read'], households: [household_id] })
    expect(await answerTo(app, 'compare_ingredients', plain)).toBe('yes')
    expect(await answerTo(app, 'compare_ingredients', { household_id, ...which(opened) })).toBe('not_allowed')
  })

  it('wants a recipe or ingredients, not both and not half', async () => {
    const opened = await open()
    const { answerTo, elin, household_id } = opened
    const { source_id } = which(opened)
    const ingredients = [{ name: 'Mjölk' }]

    for (const given of [
      {},
      { source_id },
      { ...which(opened), ingredients },
      { ingredients, servings: 2 },
    ]) {
      expect(await answerTo(elin, 'compare_ingredients', { household_id, ...given })).toBe('bad_request')
    }
  })
})

describe('adding a recipe to a list', () => {
  it('adds only what is short, by the name it has at home', async () => {
    const opened = await open()
    const { ask, elin, list_id, partsOn } = opened
    const { changes } = await ask(elin, 'add_recipe_to_list', { list_id, ...which(opened) })

    expect(changes.map(({ item }) => item?.parts[0]?.label)).toEqual([porridge.title, porridge.title])
    expect(await partsOn(elin)).toEqual([
      { name: 'lagerblad', total: [{ amount: 2, unit: null }], urls: [RECIPE] },
      { name: 'Mjölk', total: [{ amount: 0.7, unit: 'l' }], urls: [RECIPE] },
    ])
  })

  it('puts things on the list in the order of the recipe', async () => {
    const { ask, elin, list_id, byggvir, source_id } = await open()
    const names = ['vetemjöl', 'jäst', 'socker', 'ägg', 'kardemumma', 'saffran', 'russin', 'pärlsocker']
    const buns = byggvir.add({ title: 'Lussebullar', ingredients: names.map((food) => ({ food })) })
    await ask(elin, 'add_recipe_to_list', { list_id, source_id, recipe_id: buns.id })

    expect((await ask(elin, 'get_list', { list_id })).items.map(({ name }) => name)).toEqual(names)
  })

  it('keeps the address of a private recipe from everyone else', async () => {
    const opened = await open()
    const { ask, elin, maja, nils, list_id, partsOn, byggvir, source_id } = opened
    await ask(elin, 'add_recipe_to_list', { list_id, ...which(opened) })
    for (const other of [maja, nils]) {
      expect((await partsOn(other)).flatMap(({ urls }) => urls)).toEqual([null, null])
    }

    const shared = byggvir.add({
      title: 'Saffransbullar',
      is_public: true,
      ingredients: [{ food: 'saffran' }],
    })
    await ask(elin, 'add_recipe_to_list', { list_id, source_id, recipe_id: shared.id })
    expect((await partsOn(nils)).find(({ name }) => name === 'saffran')?.urls).toEqual([
      'https://byggvir.example.org/r/saffransbullar',
    ])
  })

  it('adds what was picked: what is short of it, or all of it when there is enough', async () => {
    const opened = await open()
    const { ask, answerTo, elin, list_id, partsOn, recipe } = opened
    const [, milk = '', rice = ''] = recipe.ingredient_ids
    await ask(elin, 'add_recipe_to_list', { list_id, ...which(opened), ingredient_ids: [milk, rice] })

    expect(await partsOn(elin)).toMatchObject([
      { name: 'Grötris', total: [{ amount: 3.5, unit: 'dl' }] },
      { name: 'Mjölk', total: [{ amount: 0.7, unit: 'l' }] },
    ])
    expect(
      await answerTo(elin, 'add_recipe_to_list', { list_id, ...which(opened), ingredient_ids: ['old'] }),
    ).toBe('conflict')
  })

  it('adds everything on a list outside a household, and for a guest, who learns nothing of the pantry', async () => {
    const opened = await open()
    const { ask, deps, elin, nils, list_id, partsOn, connect, recipe } = opened
    const own = makeList(deps, { maker: elin })
    await ask(elin, 'add_recipe_to_list', { list_id: own, ...which(opened), servings: 16 })
    expect((await partsOn(elin, own)).map(({ name, total }) => [name, total[0]?.amount])).toEqual([
      ['kanelstång', undefined],
      ['lagerblad', 4],
      ['mjölk', 2],
      ['rundkornigt ris (grötris)', 7],
      ['smör', 2],
      ['vatten', 6],
    ])

    const source_id = await connect(nils)
    const { changes } = await ask(nils, 'add_recipe_to_list', { list_id, source_id, recipe_id: recipe.id })
    expect(changes.map(({ item }) => [item?.name, item?.thing_id])).toEqual(
      porridge.ingredients.flatMap((row) => (typeof row === 'string' ? [] : [[row.food, null]])),
    )
  })

  it('is for everyone on the list who has a Byggvir, and nobody else', async () => {
    const opened = await open()
    const { answerTo, connect, maja, nils, sten, list_id, recipe } = opened
    for (const [someone, answer] of [
      [maja, 'yes'],
      [nils, 'yes'],
      [sten, 'not_found'],
    ] as const) {
      const input = { list_id, source_id: await connect(someone), recipe_id: recipe.id }
      expect(await answerTo(someone, 'add_recipe_to_list', input)).toBe(answer)
    }
    expect(await answerTo(maja, 'add_recipe_to_list', { list_id, ...which(opened) })).toBe('not_found')
  })

  it('lets an app without the pantry add only what it picks, without telling what is at home', async () => {
    const opened = await open()
    const { ask, answerTo, deps, elin, list_id, recipe } = opened
    const app = makeApp(deps, elin, {
      rights: ['lists:read', 'lists:add', 'recipes:read'],
      lists: [list_id],
    })
    const [, milk = ''] = recipe.ingredient_ids

    expect(await answerTo(app, 'add_recipe_to_list', { list_id, ...which(opened) })).toBe('not_allowed')
    const { changes } = await ask(app, 'add_recipe_to_list', {
      list_id,
      ...which(opened),
      ingredient_ids: [milk],
    })
    expect(changes[0]?.item).toMatchObject({ total: [{ amount: 1, unit: 'l' }], thing_id: null })
    expect(
      await answerTo(makeApp(deps, elin, { rights: ['lists:add'], lists: [list_id] }), 'add_recipe_to_list', {
        list_id,
        ...which(opened),
      }),
    ).toBe('not_allowed')
  })

  it('happens once when it is sent twice', async () => {
    const opened = await open()
    const { ask, elin, list_id, partsOn } = opened
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen: 1 }
    const send = () => ask(elin, 'add_recipe_to_list', { list_id, ...which(opened), change })

    expect(await send()).toEqual(await send())
    expect((await partsOn(elin))[1]?.total).toEqual([{ amount: 0.7, unit: 'l' }])
  })
})
