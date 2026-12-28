import type { InputOf, NewThing, OutputOf, Quantity, Right } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { author, change, item, place, thing } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList } from '../testing/people.ts'
import { newId } from '../tokens.ts'

const forTheHousehold = { runs: 'yes', member: 'yes', guest: 'not_found', stranger: 'not_found' }

const only = <One>(all: readonly One[]): One => {
  const [one] = all
  if (one === undefined || all.length > 1) throw new Error(`Expected one, not ${all.length}`)

  return one
}

const thingIn = ({ changes }: Pick<OutputOf<'add_things'>, 'changes'>) => {
  const { thing: found } = only(changes)
  if (found === null) throw new Error('The change has no thing')

  return found
}

const add = async ({ ask, elin, household_id }: House, ...things: NewThing[]) =>
  ask(elin, 'add_things', { household_id, things })

const placed = async (house: House, name: string, room = 'Köket') => {
  const { places } = await house.ask(house.elin, 'add_place', {
    household_id: house.household_id,
    name,
    room,
  })

  return only(places.filter((one) => one.name === name && one.room === room)).id
}

const rice = async (house: House, stock: NewThing['stock'] = [{ amount: 1, unit: 'kg' }]) => ({
  thing_id: thingIn(await add(house, { name: 'Grötris', stock })).id,
})

const shown = (amounts: readonly Quantity[], level: string) =>
  amounts.length === 0 ? level : amounts.map(({ amount, unit }) => `${amount} ${unit ?? 'st'}`).join(' + ')

const whatIsWhere = async ({ ask, elin, household_id }: House) => {
  const { places, things } = await ask(elin, 'get_pantry', { household_id })
  const nameOf = new Map(places.map(({ id, name }) => [id, name]))

  return Object.fromEntries(
    things.map(({ name, stock }) => [
      name,
      Object.fromEntries(
        stock.map(({ place_id, level, amounts }) => [
          nameOf.get(place_id ?? '') ?? 'nowhere',
          shown(amounts, level),
        ]),
      ),
    ]),
  )
}

describe('who may do what in the pantry', () => {
  it('the household sees it, and nobody else', async () => {
    expect(await whoMay('get_pantry', ({ household_id }) => ({ household_id }))).toEqual(forTheHousehold)
    expect(await whoMay('find_things', ({ household_id }) => ({ household_id, q: 'ris' }))).toEqual(
      forTheHousehold,
    )
    expect(await whoMay('get_thing', async (house) => rice(house))).toEqual(forTheHousehold)
  })

  it('the household changes it, and nobody else', async () => {
    const counted = { place_id: null, level: 'some' as const }
    const things = [{ name: 'Ris' }]

    expect(await whoMay('add_things', ({ household_id }) => ({ household_id, things }))).toEqual(
      forTheHousehold,
    )
    expect(
      await whoMay('update_thing', async (house) => ({ ...(await rice(house)), note: 'Till jul' })),
    ).toEqual(forTheHousehold)
    expect(await whoMay('remove_thing', async (house) => rice(house))).toEqual(forTheHousehold)
    expect(await whoMay('restore_thing', async (house) => rice(house))).toEqual(forTheHousehold)
    expect(await whoMay('set_stock', async (house) => ({ ...(await rice(house)), ...counted }))).toEqual(
      forTheHousehold,
    )
    expect(
      await whoMay('move_stock', async (house) => ({
        ...(await rice(house)),
        from_place_id: null,
        to_place_id: await placed(house, 'Skafferiet'),
      })),
    ).toEqual(forTheHousehold)
    expect(await whoMay('use_up', async (house) => ({ ...(await rice(house)), place_id: null }))).toEqual(
      forTheHousehold,
    )
  })

  it('only those who run it choose what is always at home, and make new places', async () => {
    const forThoseWhoRunIt = { ...forTheHousehold, member: 'not_allowed' }
    const adding = (one: NewThing) =>
      whoMay('add_things', ({ household_id }) => ({ household_id, things: [one] }))

    expect(await adding({ name: 'Salt', always_at_home: true })).toEqual(forThoseWhoRunIt)
    expect(await adding({ name: 'Salt', always_at_home: false })).toEqual(forTheHousehold)
    expect(await adding({ name: 'Salt', stock: [{ place: 'Skafferiet' }] })).toEqual(forThoseWhoRunIt)
    expect(
      await whoMay('update_thing', async (house) => ({ ...(await rice(house)), always_at_home: true })),
    ).toEqual(forThoseWhoRunIt)
    expect(
      await whoMay('add_things', async (house) => {
        await add(house, { name: 'Salt', always_at_home: true, stock: [{ place: 'Skafferiet' }] })

        return {
          household_id: house.household_id,
          things: [{ name: 'salt', always_at_home: true, stock: [{ place: 'skafferiet' }] }],
        }
      }),
    ).toEqual(forTheHousehold)
  })

  it('an app needs the right and the household', async () => {
    const house = openHouse()
    const { deps, elin, household_id, answerTo } = house
    const other_id = makeHousehold(deps, { runs: [elin] })
    const { thing_id } = await rice(house)
    const tryWith = async (rights: Right[], household: string) => {
      const app = makeApp(deps, elin, { rights, households: [household] })
      const things = [{ name: 'Ris', stock: [{ place: `Hylla ${rights.length}` }] }]

      return [
        await answerTo(app, 'get_pantry', { household_id }),
        await answerTo(app, 'use_up', { thing_id, place_id: null }),
        await answerTo(app, 'add_things', { household_id, things }),
      ]
    }

    expect(await tryWith(['lists:write'], household_id)).toEqual([
      'not_allowed',
      'not_allowed',
      'not_allowed',
    ])
    expect(await tryWith(['pantry:read'], household_id)).toEqual(['yes', 'not_allowed', 'not_allowed'])
    expect(await tryWith(['pantry:write'], household_id)).toEqual(['yes', 'yes', 'not_allowed'])
    expect(await tryWith(['pantry:write', 'households:write'], household_id)).toEqual(['yes', 'yes', 'yes'])
    expect(await tryWith(['pantry:write', 'households:write'], other_id)).toEqual([
      'not_found',
      'not_found',
      'not_found',
    ])
  })

  it('things and places of another household are out of reach', async () => {
    const house = openHouse()
    const { deps, elin, sten, ask, answerTo, household_id } = house
    const other_id = makeHousehold(deps, { runs: [sten] })
    const made = await ask(sten, 'add_things', {
      household_id: other_id,
      things: [{ name: 'Ris', stock: [{ place: 'Hans hylla' }] }],
    })
    const his = thingIn(made)
    const { thing_id } = await rice(house)
    const place_id = his.stock[0]?.place_id ?? ''
    const things = [{ id: his.id, name: 'Ris' }]

    expect(await answerTo(elin, 'get_thing', { thing_id: his.id })).toBe('not_found')
    expect(await answerTo(elin, 'remove_thing', { thing_id: his.id })).toBe('not_found')
    expect(await answerTo(elin, 'set_stock', { thing_id, place_id, level: 'some' })).toBe('not_found')
    expect(await answerTo(elin, 'move_stock', { thing_id, from_place_id: null, to_place_id: place_id })).toBe(
      'not_found',
    )
    expect(
      await answerTo(elin, 'add_things', { household_id, things: [{ name: 'Te', stock: [{ place_id }] }] }),
    ).toBe('not_found')
    expect(await answerTo(elin, 'add_things', { household_id, things })).toBe('bad_request')
  })
})

const kitchen = { room: 'Köket' }
const cellar = { room: 'Källaren' }
const fridge = { ...kitchen, place: 'Kylskåpet' }
const larder = { ...kitchen, place: 'Skafferiet' }
const spices = { ...kitchen, place: 'Kryddhyllan' }
const shelf = { ...cellar, place: 'Källarhyllan' }
const freezer = { ...cellar, place: 'Frysen' }
const roots = { ...cellar, place: 'Jordkällaren' }

const ekbacken: NewThing[] = [
  { name: 'Ägg', stock: [{ ...fridge, amount: 8 }] },
  { name: 'Smör', stock: [{ ...fridge, amount: 250, unit: 'g' }] },
  { name: 'Mjölk', stock: [{ ...fridge, amount: 3, unit: 'dl' }] },
  { name: 'Senap', stock: [fridge] },
  {
    name: 'Grötris',
    other_names: ['Rundkornigt ris'],
    grams_per_dl: 85,
    stock: [
      { ...larder, amount: 300, unit: 'g' },
      { ...shelf, amount: 1, unit: 'kg', spot: 'R2' },
    ],
  },
  {
    name: 'Krossade tomater',
    stock: [
      { ...larder, amount: 2, unit: 'burk' },
      { ...shelf, amount: 10, unit: 'burkar' },
    ],
  },
  { name: 'Mandelmjöl', stock: [{ ...larder, amount: 100, unit: 'g' }] },
  { name: 'Rapsolja', stock: [{ ...larder, amount: 5, unit: 'dl' }] },
  { name: 'Bakpulver', stock: [{ ...larder, amount: 1, unit: 'burk' }] },
  { name: 'Fiberhusk', stock: [larder] },
  { name: 'Kanelstänger', stock: [spices] },
  { name: 'Kardemumma', note: 'Den hela, inte malen', stock: [{ ...spices, amount: 1, unit: 'burk' }] },
  { name: 'Kryddnejlika', stock: [spices] },
  { name: 'Lagerblad', stock: [spices] },
  { name: 'Vetemjöl', stock: [{ ...shelf, amount: 4, unit: 'kg' }] },
  { name: 'Lingon', stock: [{ ...freezer, amount: 2, unit: 'kg' }] },
  { name: 'Ärtor', stock: [{ ...freezer, amount: 500, unit: 'g' }] },
  { name: 'Kanelbullar', stock: [{ ...freezer, amount: 12 }] },
  { name: 'Potatis', note: 'Ät de små först', stock: [{ ...roots, amount: 10, unit: 'kg' }] },
  { name: 'Morötter', stock: [{ ...roots, amount: 3, unit: 'kg' }] },
  { name: 'Salt', always_at_home: true },
  { name: 'Diskmedel', skips_pantry: true },
]

const mockup = {
  Bakpulver: { Skafferiet: '1 burk' },
  Diskmedel: {},
  Fiberhusk: { Skafferiet: 'some' },
  Grötris: { Skafferiet: '300 g', Källarhyllan: '1 kg' },
  Kanelbullar: { Frysen: '12 st' },
  Kanelstänger: { Kryddhyllan: 'some' },
  Kardemumma: { Kryddhyllan: '1 burk' },
  'Krossade tomater': { Skafferiet: '2 burk', Källarhyllan: '10 burk' },
  Kryddnejlika: { Kryddhyllan: 'some' },
  Lagerblad: { Kryddhyllan: 'some' },
  Lingon: { Frysen: '2 kg' },
  Mandelmjöl: { Skafferiet: '100 g' },
  Mjölk: { Kylskåpet: '3 dl' },
  Morötter: { Jordkällaren: '3 kg' },
  Potatis: { Jordkällaren: '10 kg' },
  Rapsolja: { Skafferiet: '5 dl' },
  Salt: {},
  Senap: { Kylskåpet: 'some' },
  Smör: { Kylskåpet: '250 g' },
  Vetemjöl: { Källarhyllan: '4 kg' },
  Ägg: { Kylskåpet: '8 st' },
  Ärtor: { Frysen: '500 g' },
}

describe('adding things', () => {
  it('loads the whole pantry of Ekbacken in one call, with its places', async () => {
    const house = openHouse()
    const { changes, seen } = await add(house, ...ekbacken)
    const pantry = await house.ask(house.elin, 'get_pantry', { household_id: house.household_id })

    expect(await whatIsWhere(house)).toEqual(mockup)
    expect(pantry.places.map(({ name, room }) => `${room}: ${name}`)).toEqual([
      'Köket: Kylskåpet',
      'Köket: Skafferiet',
      'Köket: Kryddhyllan',
      'Källaren: Källarhyllan',
      'Källaren: Frysen',
      'Källaren: Jordkällaren',
    ])
    expect(changes.map(({ thing: one }) => one?.name)).toEqual(ekbacken.map(({ name }) => name))
    expect(
      changes.map(({ thing: one }) => one).toSorted((a, b) => ((a?.id ?? '') < (b?.id ?? '') ? -1 : 1)),
    ).toEqual(pantry.things.toSorted((a, b) => (a.id < b.id ? -1 : 1)))
    expect(pantry.seen).toBe(seen)
    expect(only(pantry.things.filter(({ name }) => name === 'Grötris'))).toMatchObject({
      other_names: ['Rundkornigt ris'],
      grams_per_dl: 85,
      stock: expect.arrayContaining([
        expect.objectContaining({ spot: 'R2', counted_by: expect.objectContaining({ name: 'Elin Ek' }) }),
      ]),
    })
  })

  it('gives the same pantry when it is loaded again', async () => {
    const house = openHouse()
    await add(house, ...ekbacken)
    await add(house, ...ekbacken)

    expect(await whatIsWhere(house)).toEqual(mockup)
  })

  it('counts what is there already, and leaves the other places alone', async () => {
    const house = openHouse()
    const { thing_id } = await rice(house, [
      { ...larder, amount: 300, unit: 'g' },
      { ...shelf, amount: 1, unit: 'kg' },
    ])
    const again = await add(house, {
      name: ' grötRIS',
      other_names: ['Ris till gröt'],
      stock: [{ place: 'skafferiet', level: 'plenty' }],
    })

    expect(thingIn(again)).toMatchObject({ id: thing_id, name: 'Grötris', other_names: ['Ris till gröt'] })
    expect(await whatIsWhere(house)).toEqual({ Grötris: { Skafferiet: 'plenty', Källarhyllan: '1 kg' } })
  })

  it('tells places with the same name apart by their rooms', async () => {
    const house = openHouse()
    await placed(house, 'Hyllan', 'Köket')
    const cellar_id = await placed(house, 'Hyllan', 'Källaren')
    const { stock } = thingIn(
      await add(house, {
        name: 'Ris',
        stock: [{ place: 'Hyllan', room: 'Källaren', amount: 1, unit: 'kg' }],
      }),
    )
    await add(house, { name: 'Te', stock: [{ place: 'Hyllan', room: 'Garaget' }] })
    const { places } = await house.ask(house.elin, 'get_household', { household_id: house.household_id })

    expect(stock).toMatchObject([{ place_id: cellar_id }])
    expect(places.map(({ room }) => room)).toEqual(['Köket', 'Källaren', 'Garaget'])
  })

  it('refuses what cannot be understood, and then adds nothing', async () => {
    const house = openHouse()
    const { elin, household_id, answerTo } = house
    const place_id = await placed(house, 'Skafferiet')
    const adding = (...things: NewThing[]) => answerTo(elin, 'add_things', { household_id, things })
    const twice = [{ place_id }, { place: 'Skafferiet' }]

    expect(await adding({ name: 'Te' }, { name: 'Ris', stock: twice })).toBe('bad_request')
    expect(await adding({ name: 'Ris', stock: [{}] }, { name: 'ris', stock: [{}] })).toBe('bad_request')
    expect(await adding({ name: 'Ris', stock: [{ place_id, place: 'Skafferiet' }] })).toBe('bad_request')
    expect(await adding({ name: 'Te' }, { name: 'Ris', stock: [{ place_id: 'gone' }] })).toBe('not_found')
    expect(await adding({ name: 'Ris', section_id: 'gone' })).toBe('not_found')
    expect(await whatIsWhere(house)).toEqual({})
  })

  it('takes what a phone sends late to a place that is gone, but does not count it twice', async () => {
    const house = openHouse()
    const { deps, elin, maja, household_id, ask } = house
    const place_id = await placed(house, 'Skafferiet')
    const { seen } = await add(house, { name: 'Ris', stock: [{ amount: 1, unit: 'kg' }] })
    await ask(elin, 'remove_place', { place_id })
    await ask(maja, 'add_things', {
      household_id,
      things: [
        { name: 'Ris', stock: [{ place_id, amount: 500, unit: 'g' }] },
        { name: 'Te', stock: [{ place_id, level: 'out' }] },
        { name: 'Bulgur', stock: [{ place_id, amount: 2, unit: 'pkt' }] },
        { name: 'Salt', stock: [{ place_id, level: 'plenty' }] },
        { name: 'Mjöl', stock: [{ place_id, level: 'not_counted' }] },
      ],
      change: { id: newId(), made_at: deps.now().toISOString(), seen },
    })

    expect(await whatIsWhere(house)).toEqual({
      Bulgur: { nowhere: '2 pkt' },
      Mjöl: {},
      Ris: { nowhere: '1 kg' },
      Salt: { nowhere: 'plenty' },
      Te: {},
    })
  })

  it('keeps a late amount for a place where nothing was left', async () => {
    const house = openHouse()
    const { deps, elin, maja, household_id, ask } = house
    const place_id = await placed(house, 'Skafferiet')
    const { seen } = await add(house, { name: 'Ris', stock: [{ place_id, level: 'out' }] })
    await ask(elin, 'remove_place', { place_id })
    await ask(maja, 'add_things', {
      household_id,
      things: [{ name: 'Ris', section_id: 'gone', stock: [{ place_id, amount: 500, unit: 'g' }] }],
      change: { id: newId(), made_at: deps.now().toISOString(), seen },
    })

    expect(await whatIsWhere(house)).toEqual({ Ris: { nowhere: '500 g' } })
  })

  it('takes the place without a room when no room is given, and the first of two in the same room', async () => {
    const house = openHouse()
    const { elin, household_id, ask, db } = house
    await ask(elin, 'add_place', { household_id, name: 'Frysen' })
    const freezer_id = db.select().from(place).get()?.id
    await placed(house, 'Frysen', 'Källaren')
    await ask(elin, 'add_place', { household_id, name: 'Lådan', room: 'Köket' })
    await ask(elin, 'add_place', { household_id, name: 'Lådan', room: 'köket' })
    const { stock } = thingIn(
      await add(house, { name: 'Ris', stock: [{ place: 'Frysen' }, { place: 'Lådan' }] }),
    )

    expect(stock).toHaveLength(2)
    expect(stock.map(({ place_id }) => place_id)).toContain(freezer_id)
    expect(db.select().from(place).all()).toHaveLength(4)
    await placed(house, 'Lådan', 'Vinden')
    expect(
      await house.answerTo(elin, 'add_things', {
        household_id,
        things: [{ name: 'Te', stock: [{ place: 'Lådan' }] }],
      }),
    ).toBe('bad_request')
  })

  it('makes a limited number of places at a time, and keeps them in order', { timeout: 20_000 }, async () => {
    const house = openHouse()
    const { elin, household_id, ask, answerTo } = house
    const upTo = (many: number) =>
      Array.from({ length: many }, (_, at) => ({
        name: `Sak ${at}`,
        stock: [{ place: `Hylla ${at}`, room: `Rum ${at % 3}` }],
      }))

    expect(await answerTo(elin, 'add_things', { household_id, things: upTo(201) })).toBe('too_large')
    expect(await answerTo(elin, 'add_things', { household_id, things: upTo(200) })).toBe('yes')
    const { places } = await ask(elin, 'get_household', { household_id })
    expect(places).toHaveLength(200)
    expect([...new Set(places.map(({ room }) => room))]).toEqual(['Rum 0', 'Rum 1', 'Rum 2'])
    expect(places.map(({ room }) => room)).toEqual(places.map(({ room }) => room).toSorted())
  })

  it('tells what is wrong, and with which thing', async () => {
    const house = openHouse()
    const { elin, maja, household_id, ask } = house
    await placed(house, 'Hyllan', 'Köket')
    await placed(house, 'Hyllan', 'Källaren')
    const adding = (who: typeof elin, one: NewThing) =>
      ask(who, 'add_things', { household_id, things: [one] }).then(() => null, refusalIn)

    expect(await adding(elin, { name: 'Te', stock: [{ place: 'Hyllan' }] })).toMatchObject({
      error: 'bad_request',
      message: expect.stringContaining('several places named Hyllan'),
    })
    expect(await adding(elin, { name: 'Te', stock: [{ room: 'Köket' }] })).toMatchObject({
      error: 'bad_request',
      message: expect.stringContaining('Köket'),
    })
    expect(await adding(maja, { name: 'Te', stock: [{ place: 'Burken' }] })).toMatchObject({
      error: 'not_allowed',
      message: expect.stringContaining('no place Burken'),
    })
    expect(await adding(elin, { name: 'Te', stock: [{ place_id: 'gone' }] })).toMatchObject({
      error: 'not_found',
      message: expect.stringContaining('gone'),
    })
    expect(await adding(elin, { name: 'Te', section_id: 'gone' })).toMatchObject({
      error: 'not_found',
      message: expect.stringContaining('Te'),
    })
    expect(await whatIsWhere(house)).toEqual({})
  })

  it('takes a limited number of amounts at a time', async () => {
    const house = openHouse()
    const { elin, household_id, answerTo } = house
    const stock = Array.from({ length: 50 }, () => ({ amount: 1 }))
    const things = Array.from({ length: 61 }, (_, at) => ({ name: `Sak ${at}`, stock }))

    expect(await answerTo(elin, 'add_things', { household_id, things })).toBe('too_large')
  })

  it('finds the same thing by its names, but not in another household', async () => {
    const house = openHouse()
    const { deps, elin, sten, ask, household_id } = house
    const other_id = makeHousehold(deps, { runs: [sten] })
    await ask(sten, 'add_things', { household_id: other_id, things: [{ name: 'Grötris', note: 'Stens' }] })
    const { thing_id } = await rice(house)
    const again = thingIn(await add(house, { name: 'Rundkornigt ris', other_names: ['grötris'] }))
    const { things } = await ask(elin, 'get_pantry', { household_id })

    expect(again).toMatchObject({ id: thing_id, note: '', other_names: ['Rundkornigt ris'] })
    expect(things).toHaveLength(1)
  })

  it('lets a member send what is always at home again, by any of its names and ids', async () => {
    const house = openHouse()
    const { elin, maja, household_id, ask, answerTo } = house
    const { id } = thingIn(await add(house, { name: 'Salt', always_at_home: true }))
    const alias = newId()
    await add(house, { id: alias, name: 'salt' })
    const adding = (one: NewThing) =>
      answerTo(maja, 'add_things', { household_id, things: [{ ...one, always_at_home: true }] })

    expect(await adding({ name: 'Koksalt', other_names: ['Salt'] })).toBe('yes')
    expect(await adding({ id: alias, name: 'Bordssalt' })).toBe('yes')
    expect(await adding({ name: 'Peppar' })).toBe('not_allowed')
    expect((await ask(elin, 'get_thing', { thing_id: alias })).thing).toMatchObject({
      id,
      always_at_home: true,
      also_ids: expect.arrayContaining([alias]),
    })
    expect(await answerTo(maja, 'set_stock', { thing_id: alias, place_id: null, level: 'plenty' })).toBe(
      'yes',
    )
  })

  it('keeps a section that somebody has chosen, or taken away', async () => {
    const house = openHouse()
    const { elin, household_id, ask } = house
    const { sections } = await ask(elin, 'set_store_order', {
      household_id,
      sections: [{ name: 'Torrt' }, { name: 'Kyl' }],
    })
    const [dry = '', cold = ''] = sections.map(({ id }) => id)
    const { id: thing_id } = thingIn(await add(house, { name: 'Ris', section_id: dry }))
    expect(thingIn(await add(house, { name: 'Ris', section_id: cold })).section_id).toBe(dry)
    await ask(elin, 'update_thing', { thing_id, section_id: '' })

    expect(thingIn(await add(house, { name: 'Ris', section_id: cold })).section_id).toBeNull()
  })

  it('tells who did it when an app acts for a person', async () => {
    const house = openHouse()
    const { deps, elin, household_id, ask } = house
    const app = makeApp(deps, elin, { rights: ['pantry:write', 'people:act'], households: [household_id] })
    const acting_for = { id: 'kim', name: 'Kim' }
    const { changes } = await ask(app, 'add_things', {
      household_id,
      things: [{ name: 'Ris', stock: [{ amount: 1, unit: 'kg' }] }],
      acting_for,
    })
    const added = only(changes)

    expect(added.by).toMatchObject({ name: 'Kim', kind: 'outside_person' })
    expect(added.thing?.stock).toMatchObject([{ counted_by: { name: 'Kim' } }])
  })
})

describe('changing a thing', () => {
  it('changes only what is given, and empties what is given empty', async () => {
    const house = openHouse()
    const { elin, maja, household_id, ask } = house
    const { sections } = await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Torrt' }] })
    const section_id = only(sections).id
    const { thing_id } = await rice(house)
    const update = async (input: Omit<InputOf<'update_thing'>, 'thing_id'>) =>
      thingIn(await ask(maja, 'update_thing', { thing_id, ...input }))
    const all = { name: 'Ris', other_names: ['Grötris'], note: 'Till jul', section_id, grams_per_dl: 85 }

    expect(await update({ ...all, skips_pantry: true })).toMatchObject({ ...all, skips_pantry: true })
    expect(await update({ note: '' })).toMatchObject({ ...all, note: '' })
    expect(
      await update({ other_names: [], section_id: '', grams_per_dl: 0, skips_pantry: false }),
    ).toMatchObject({
      name: 'Ris',
      other_names: [],
      section_id: null,
      grams_per_dl: null,
      skips_pantry: false,
    })
    expect((await ask(maja, 'update_thing', { thing_id, always_at_home: false })).changes).toEqual([])
  })

  it('removes it and brings it back with everything on it', async () => {
    const house = openHouse()
    const { elin, maja, household_id, ask } = house
    const { thing_id } = await rice(house)
    await ask(maja, 'remove_thing', { thing_id })
    const find = async (removed?: boolean) =>
      (await ask(elin, 'find_things', { household_id, q: 'ris', removed })).things.map(({ id }) => id)

    expect(await whatIsWhere(house)).toEqual({})
    expect(await find()).toEqual([])
    expect(await find(true)).toEqual([thing_id])
    expect((await ask(elin, 'get_thing', { thing_id })).thing.removed).toMatchObject({
      by: { name: 'Maja Ek' },
    })
    await ask(elin, 'restore_thing', { thing_id })
    expect(await whatIsWhere(house)).toEqual({ Grötris: { nowhere: '1 kg' } })
  })

  it('is kept with a mark when somebody else changed it meanwhile, and is still in the pantry', async () => {
    const house = openHouse()
    const { deps, elin, maja, ask } = house
    const { seen } = await add(house, { name: 'Grötris' })
    const thing_id = only(house.db.select().from(thing).all()).id
    await ask(elin, 'set_stock', { thing_id, place_id: null, level: 'plenty' })
    const late = { id: newId(), made_at: deps.now().toISOString(), seen }

    expect(thingIn(await ask(maja, 'remove_thing', { thing_id, change: late }))).toMatchObject({
      removed: null,
      kept: { removal: { by: { name: 'Maja Ek' } }, because: [{ by: { name: 'Elin Ek' }, did: 'counted' }] },
    })
    expect(await whatIsWhere(house)).toEqual({ Grötris: { nowhere: 'plenty' } })
  })
})

describe('how much there is', () => {
  it('is counted, moved and used up, place by place', async () => {
    const house = openHouse()
    const { elin, maja, ask, answerTo } = house
    const { thing_id } = await rice(house, [{ ...larder, amount: 300, unit: 'g' }])
    const larder_id = house.db.select().from(place).get()?.id ?? null
    const shelf_id = await placed(house, 'Källarhyllan', 'Källaren')
    const counted = thingIn(
      await ask(maja, 'set_stock', {
        thing_id,
        place_id: shelf_id,
        level: 'some',
        amount: 1,
        unit: 'kg',
        spot: 'R2',
      }),
    )
    expect(counted.stock.find(({ place_id }) => place_id === shelf_id)).toMatchObject({
      spot: 'R2',
      counted_by: { name: 'Maja Ek' },
      counted_at: expect.any(String),
    })

    const from = { thing_id, from_place_id: shelf_id, to_place_id: larder_id }
    await ask(elin, 'move_stock', { ...from, amount: 400, unit: 'g' })
    expect(await whatIsWhere(house)).toEqual({ Grötris: { Skafferiet: '700 g', Källarhyllan: '0.6 kg' } })
    await ask(elin, 'move_stock', from)
    expect(await whatIsWhere(house)).toEqual({ Grötris: { Skafferiet: '1.3 kg', Källarhyllan: 'out' } })
    await ask(elin, 'use_up', { thing_id, place_id: larder_id })
    expect(await whatIsWhere(house)).toEqual({ Grötris: { Skafferiet: 'out', Källarhyllan: 'out' } })

    expect(await answerTo(elin, 'move_stock', { ...from, to_place_id: shelf_id })).toBe('bad_request')
    expect(await answerTo(elin, 'move_stock', { ...from, amount: 0 })).toBe('bad_request')
  })

  it('says where in the place it is, without counting again', async () => {
    const house = openHouse()
    const { elin, maja, ask, answerTo } = house
    const place_id = await placed(house, 'Lådorna', 'Källaren')
    const { thing_id } = await rice(house, [{ place_id, amount: 1, unit: 'kg', spot: 'A' }])
    const stockAfter = async (input: Omit<InputOf<'set_stock'>, 'thing_id' | 'place_id'>) =>
      thingIn(await ask(maja, 'set_stock', { thing_id, place_id, ...input })).stock

    expect(await stockAfter({ spot: 'C' })).toMatchObject([
      { spot: 'C', level: 'some', amounts: [{ amount: 1, unit: 'kg' }], counted_by: { name: 'Elin Ek' } },
    ])
    expect(house.db.select().from(change).all().at(-1)).toMatchObject({ did: 'details', place_id })
    expect(await stockAfter({ spot: '' })).toMatchObject([{ spot: '', level: 'some' }])

    const set = async (input: Partial<InputOf<'set_stock'>>) =>
      answerTo(elin, 'set_stock', { thing_id, place_id, ...input })
    expect(await set({})).toBe('bad_request')
    expect(await set({ spot: 'C', amount: 2 })).toBe('bad_request')
    expect(await set({ spot: 'C', unit: 'kg' })).toBe('bad_request')
    expect(await set({ spot: 'C', place_id: 'gone' })).toBe('not_found')
  })

  it('is moved to where in the new place it goes', async () => {
    const house = openHouse()
    const { deps, elin, ask } = house
    const from_place_id = await placed(house, 'Skafferiet')
    const to_place_id = await placed(house, 'Lådorna', 'Källaren')
    const { seen } = await ask(elin, 'get_pantry', { household_id: house.household_id })
    const { thing_id } = await rice(house, [
      { place_id: from_place_id, amount: 1, unit: 'kg', spot: 'Överst' },
    ])
    const from = { thing_id, from_place_id, spot: 'C' }
    const moved = thingIn(await ask(elin, 'move_stock', { ...from, to_place_id, amount: 400, unit: 'g' }))
    const spots = Object.fromEntries(moved.stock.map(({ place_id, spot }) => [place_id, spot]))

    expect(spots).toEqual({ [from_place_id]: 'Överst', [to_place_id]: 'C' })

    const late = { id: newId(), made_at: deps.now().toISOString(), seen }
    const { stock } = thingIn(await ask(elin, 'move_stock', { ...from, to_place_id: 'gone', change: late }))
    expect(stock.find(({ place_id }) => place_id === null)).toMatchObject({ level: 'some', spot: '' })
  })

  it.each(['plenty', 'out', 'not_counted'] as const)('has no amount when it is %s', async (level) => {
    const house = openHouse()
    const { thing_id } = await rice(house)
    const input = { thing_id, place_id: null, level, amount: 5, unit: 'kg' }

    expect(thingIn(await house.ask(house.elin, 'set_stock', input)).stock).toMatchObject([
      { level, amounts: [], counted_amount: null, counted_unit: null },
    ])
    expect(house.db.select().from(change).all().at(-1)).toMatchObject({ did: 'counted', amount: null })
  })

  it('keeps what was in a place that is removed', async () => {
    const house = openHouse()
    const { elin, ask } = house
    await rice(house, [
      { ...larder, amount: 300, unit: 'g' },
      { amount: 1, unit: 'kg' },
    ])
    const place_id = house.db.select().from(place).get()?.id ?? ''
    await ask(elin, 'remove_place', { place_id })

    expect(await whatIsWhere(house)).toEqual({ Grötris: { nowhere: '1.3 kg' } })
  })
})

describe('finding things', () => {
  const found = async (house: House, q: string) =>
    (await house.ask(house.maja, 'find_things', { household_id: house.household_id, q })).things.map(
      ({ name }) => name,
    )

  it('gives the best match first, by name and other names, and then by place', async () => {
    const house = openHouse()
    await add(
      house,
      { name: 'Marisk', stock: [{ place: 'Risskåpet' }] },
      { name: 'Vilda risgryn' },
      { name: 'Risnudlar' },
      { name: 'Basmati', other_names: ['Ris'] },
      { name: 'Salt', stock: [{ place: 'Risskåpet', spot: 'Burk 4' }] },
      { name: 'Peppar', stock: [{ place: 'Risskåpet', level: 'out' }] },
    )

    expect(await found(house, ' RIS')).toEqual(['Basmati', 'Risnudlar', 'Vilda risgryn', 'Marisk', 'Salt'])
    expect(await found(house, 'burk 4')).toEqual(['Salt'])
    await add(house, { name: 'Lingon', stock: [{ place: 'Frysen', room: 'Källaren' }] })
    expect(await found(house, 'källaren')).toEqual(['Lingon'])
    expect(await found(house, 'saffran')).toEqual([])
  })
})

describe('one thing', () => {
  it('tells which lists have it, but only those that the reader sees', async () => {
    const house = openHouse()
    const { deps, db, elin, maja, household_id, list_id, ask } = house
    const { thing_id } = await rice(house)
    const personal = makeList(deps, { name: 'Presenter', maker: elin })
    const removed_at = deps.now().toISOString()
    const put = (id: string, on: string, more: Partial<typeof item.$inferInsert> = {}) => {
      const added_by = db.select().from(author).get()?.id ?? ''
      const row = { seq: 1, name: 'Grötris', name_key: 'grötris', added_at: removed_at, written: {} }
      db.insert(item)
        .values({ id, list_id: on, thing_id, added_by, ...row, ...more })
        .run()
    }
    put('on-list', list_id)
    put('removed', list_id, { removed_at })
    put('personal', personal)
    const listsFor = async (who: Parameters<typeof ask>[0]) =>
      (await ask(who, 'get_thing', { thing_id })).on_lists.map(({ item_id }) => item_id)

    expect((await ask(maja, 'get_thing', { thing_id })).on_lists).toEqual([
      { list_id, item_id: 'on-list', name: 'Veckohandling', total: [] },
    ])
    const app = (rights: Right[], lists: string[]) =>
      makeApp(deps, elin, { rights, lists, households: [household_id] })
    expect(await listsFor(app(['pantry:read'], [list_id]))).toEqual([])
    expect(await listsFor(app(['pantry:read', 'lists:read'], []))).toEqual([])
    expect(await listsFor(app(['pantry:read', 'lists:read'], [list_id]))).toEqual(['on-list'])
  })
})
