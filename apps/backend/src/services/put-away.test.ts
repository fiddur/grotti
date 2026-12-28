import type { InputOf, NewThing, PutAway } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { asc, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'
import type { Someone } from '../testing/people.ts'

import { bought, change, item, needBought, needSet } from '../db/schema.ts'
import { askingIn } from '../testing/ask.ts'
import { seedEkbacken } from '../testing/ekbacken.ts'
import { testDeps } from '../testing/harness.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList } from '../testing/people.ts'
import { newId } from '../tokens.ts'
import { authorOf } from './authors.ts'
import { lastSeq } from './changes.ts'
import { readItems } from './items.ts'
import { thingNamed } from './things.ts'
import { writeItem } from './writes.ts'

const NOW = Date.parse('2026-12-27T12:00:00.000Z')

const at = (minute: number): string => new Date(NOW + minute * 60_000).toISOString()

const openShop = () => {
  let minute = 0
  const house = openHouse({ now: () => new Date(NOW + minute * 60_000) })
  const { deps, db, household_id, ask } = house

  const callBy = (who: Someone, seen?: number) => ({
    deps,
    now: deps.now(),
    viewer: who.viewer(),
    made: { at: deps.now().toISOString(), seen: seen ?? ('everything' as const) },
    acting_for: null,
  })
  const inList = { id: house.list_id, household_id }
  const buy = (name: string, who: Someone = house.elin, list = inList): string => {
    const id = newId()
    const part = { id: newId(), kind: 'added' as const, amount: null, unit: null, label: null, url: null }
    const thing_id = thingNamed(db, household_id, name)
    writeItem(db, callBy(who), list, { deed: { did: 'added', id, name, thing_id, section_id: null, part } })
    writeItem(db, callBy(who), list, { item_id: id, deed: { did: 'ticked' } })

    return id
  }
  const tick = (who: Someone, item_id: string, seen?: number) =>
    writeItem(db, callBy(who, seen), inList, { item_id, deed: { did: 'ticked' } })

  const add = async (...things: NewThing[]) => ask(house.elin, 'add_things', { household_id, things })
  const putAway = async (who: Someone, items: PutAway[], sent?: InputOf<'put_away'>['change']) =>
    ask(who, 'put_away', { list_id: house.list_id, items, change: sent })
  const stockOf = async (name: string) => {
    const { things, places } = await ask(house.elin, 'get_pantry', { household_id })
    const nameOf = new Map(places.map((place) => [place.id, place.name]))

    return things
      .find((one) => nameKey(one.name) === nameKey(name))
      ?.stock.map(({ place_id, level, amounts }) => ({
        in: nameOf.get(place_id ?? '') ?? null,
        level,
        amounts: amounts.map(({ amount, unit }) => `${amount} ${unit ?? 'st'}`),
      }))
  }

  return {
    ...house,
    callBy,
    inList,
    buy,
    tick,
    add,
    putAway,
    stockOf,
    wait: (minutes: number) => {
      minute += minutes
    },
  }
}

const placeIn = async (
  { ask, elin, household_id }: Pick<House, 'ask' | 'elin' | 'household_id'>,
  name: string,
) => {
  const { places } = await ask(elin, 'add_place', { household_id, name })

  return places.find((place) => place.name === name)?.id ?? ''
}

describe('putting the shopping away', () => {
  it('gives what the mockup shows', async () => {
    const deps = testDeps()
    const { people, lists, households } = seedEkbacken(deps)
    const { ask } = askingIn(deps)
    const household_id = households.ekbacken
    const list_id = lists.veckohandling
    const onList = () =>
      deps.db.select().from(item).where(eq(item.list_id, list_id)).orderBy(asc(item.added_at)).all()
    const idOf = (name: string) => onList().find((one) => one.name === name)?.id ?? ''
    const { places } = await ask(people.olle, 'get_household', { household_id })
    const placeOf = (name: string) => places.find((place) => place.name === name)?.id ?? ''
    const put = (name: string, amount: number, unit: string, place: string) => ({
      item_id: idOf(name),
      amount,
      unit,
      place_id: placeOf(place),
    })

    const { changes } = await ask(people.olle, 'put_away', {
      list_id,
      items: [
        put('Mjölk', 1.7, 'l', 'Kylskåpet'),
        put('Vispgrädde', 5, 'dl', 'Kylskåpet'),
        put('Mandelmjöl', 500, 'g', 'Skafferiet'),
        put('Kaffe', 2, 'pkt', 'Skafferiet'),
        put('Gul lök', 1, 'kg', 'Jordkällaren'),
        { item_id: idOf('Bananer'), skip_pantry: true },
        { item_id: idOf('Diskmedel'), skip_pantry: true },
      ],
    })
    const { things } = await ask(people.elin, 'get_pantry', { household_id })
    const known = (name: string) => things.find((thing) => thing.name === name)
    const whatIsIn = (name: string) =>
      known(name)?.stock.map(({ place_id, amounts }) => [
        places.find(({ id }) => id === place_id)?.name,
        amounts,
      ])

    expect(whatIsIn('Mjölk')).toEqual([['Kylskåpet', [{ amount: 2, unit: 'l' }]]])
    expect(whatIsIn('Vispgrädde')).toEqual([['Kylskåpet', [{ amount: 5, unit: 'dl' }]]])
    expect(whatIsIn('Mandelmjöl')).toEqual([['Skafferiet', [{ amount: 600, unit: 'g' }]]])
    expect(whatIsIn('Kaffe')).toEqual([['Skafferiet', [{ amount: 2, unit: 'pkt' }]]])
    expect(whatIsIn('Gul lök')).toEqual([['Jordkällaren', [{ amount: 1, unit: 'kg' }]]])
    expect(known('Mjölk')).toMatchObject({ usual_place_id: placeOf('Kylskåpet'), skips_pantry: false })
    expect(known('Bananer')).toMatchObject({ stock: [], skips_pantry: true })
    expect(known('Diskmedel')).toMatchObject({ stock: [], skips_pantry: true })
    expect(
      onList()
        .filter(({ removed }) => removed === null)
        .map(({ name }) => name)
        .toSorted(),
    ).toEqual(['Dill', 'Toalettpapper', 'Vaniljpulver', 'Äpplen'])
    expect(changes.filter(({ kind }) => kind === 'item')).toHaveLength(7)
    expect(changes.filter(({ kind }) => kind === 'thing').map(({ thing }) => thing?.name)).toEqual([
      'Mjölk',
      'Vispgrädde',
      'Mandelmjöl',
      'Kaffe',
      'Gul lök',
      'Bananer',
    ])
    expect(changes.every(({ item: one }) => one === null || one.removed?.did === 'put_away')).toBe(true)
  })

  it('is for the household, and not for guests on the list', async () => {
    expect(
      await whoMay('put_away', async (house) => {
        const { elin, household_id, list_id, deps, db } = house
        const list = { id: list_id, household_id }
        const call = {
          deps,
          now: deps.now(),
          viewer: elin.viewer(),
          made: { at: deps.now().toISOString(), seen: 'everything' as const },
          acting_for: null,
        }
        const part = { id: newId(), kind: 'added' as const, amount: 1, unit: null, label: null, url: null }
        const milk = {
          did: 'added' as const,
          id: 'milk',
          name: 'Mjölk',
          thing_id: null,
          section_id: null,
          part,
        }
        writeItem(db, call, list, { deed: milk })

        return { list_id, items: [{ item_id: 'milk' }] }
      }),
    ).toEqual({ runs: 'yes', member: 'yes', guest: 'not_allowed', stranger: 'not_found' })
  })

  it('needs the pantry of the household, and a list that has one', async () => {
    const { deps, elin, household_id, list_id, answerTo, buy, add } = openShop()
    const item_id = buy('Mjölk')
    const place_id = await placeIn({ ask: askingIn(deps).ask, elin, household_id }, 'Hyllan')
    const personal = makeList(deps, { maker: elin })
    const app = (households: string[]) =>
      makeApp(deps, elin, { rights: ['lists:write', 'pantry:write'], lists: 'every', households })
    const items = [{ item_id }]
    await add({ name: 'Mjölk' })

    expect(await answerTo(app([]), 'put_away', { list_id, items })).toBe('not_allowed')
    expect(await answerTo(elin, 'put_away', { list_id: personal, items })).toBe('bad_request')
    expect(await answerTo(elin, 'put_away', { list_id, items: [{ item_id: 'gone' }] })).toBe('not_found')
    expect(await answerTo(elin, 'put_away', { list_id, items: [{ item_id, place_id: 'gone' }] })).toBe(
      'not_found',
    )
    expect(await answerTo(app([household_id]), 'put_away', { list_id, items: [{ item_id, place_id }] })).toBe(
      'yes',
    )
  })

  it('makes a thing of what the pantry has not had, in the same section', async () => {
    const shop = openShop()
    const { db, elin, household_id, ask, buy, putAway, stockOf } = shop
    const { sections } = await ask(elin, 'set_store_order', { household_id, sections: [{ name: 'Torrt' }] })
    const section_id = sections[0]?.id ?? ''
    const place_id = await placeIn(shop, 'Skafferiet')
    const item_id = buy('Bulgur')
    db.update(item).set({ section_id }).where(eq(item.id, item_id)).run()
    await putAway(elin, [{ item_id, place_id, amount: 1, unit: 'kg', spot: 'R2' }])
    const { things } = await ask(elin, 'find_things', { household_id, q: 'bulgur' })

    expect(things).toMatchObject([
      { name: 'Bulgur', section_id, usual_place_id: place_id, stock: [{ spot: 'R2' }] },
    ])
    expect(await stockOf('Bulgur')).toEqual([{ in: 'Skafferiet', level: 'some', amounts: ['1 kg'] }])
  })

  it('splits what was bought between places, and what is kept nowhere is there without a place', async () => {
    const shop = openShop()
    const { db, elin, buy, putAway, stockOf } = shop
    const place_id = await placeIn(shop, 'Skafferiet')
    const item_id = buy('Tomater')
    const { changes } = await putAway(elin, [
      { item_id, place_id, amount: 2, unit: 'burk' },
      { item_id, amount: 10, unit: 'burk' },
      { item_id, skip_pantry: true },
    ])

    expect((await stockOf('Tomater'))?.toSorted((one) => (one.in === null ? 1 : -1))).toEqual([
      { in: 'Skafferiet', level: 'some', amounts: ['2 burk'] },
      { in: null, level: 'some', amounts: ['10 burk'] },
    ])
    expect(changes.map(({ kind }) => kind)).toEqual(['thing', 'item'])
    expect(changes[0]?.thing).toMatchObject({ usual_place_id: place_id, skips_pantry: false })
    expect(db.select().from(bought).all()).toMatchObject([{ name: 'Tomater', thing_id: changes[0]?.id }])
  })

  it('remembers what skips the pantry, until it is put there', async () => {
    const { elin, ask, buy, putAway, stockOf, household_id } = openShop()
    const skips = async () =>
      (await ask(elin, 'get_pantry', { household_id })).things.map(({ name, skips_pantry }) => [
        name,
        skips_pantry,
      ])
    await putAway(elin, [{ item_id: buy('Bananer'), skip_pantry: true }])
    expect(await skips()).toEqual([['Bananer', true]])

    await putAway(elin, [{ item_id: buy('Bananer') }])
    expect(await skips()).toEqual([['Bananer', false]])
    expect(await stockOf('Bananer')).toEqual([{ in: null, level: 'some', amounts: [] }])
  })

  it('makes a new thing when the old one has been removed from the pantry', async () => {
    const { elin, ask, add, buy, putAway, stockOf } = openShop()
    const { changes } = await add({ name: 'Ris', stock: [{ amount: 300, unit: 'g' }] })
    const item_id = buy('Ris')
    await ask(elin, 'remove_thing', { thing_id: changes[0]?.id ?? '' })
    await putAway(elin, [{ item_id, amount: 1, unit: 'kg' }])

    expect(await stockOf('Ris')).toEqual([{ in: null, level: 'some', amounts: ['1 kg'] }])
  })
})

describe('putting away while others do the same', () => {
  it('counts it once when two people put the same thing away', async () => {
    const { db, elin, maja, buy, putAway, stockOf, wait } = openShop()
    const item_id = buy('Mjölk')
    const seen = lastSeq(db)
    wait(10)
    await putAway(elin, [{ item_id, amount: 1, unit: 'l' }])
    const late = { id: newId(), made_at: at(5), seen }
    const { changes } = await putAway(maja, [{ item_id, amount: 1, unit: 'l' }], late)

    expect(await stockOf('Mjölk')).toEqual([{ in: null, level: 'some', amounts: ['1 l'] }])
    expect(changes).toMatchObject([{ kind: 'item', item: { removed: { did: 'put_away' } } }])
    expect(db.select().from(bought).all()).toHaveLength(1)
  })

  it('counts it again when somebody ticked it off after that, since it was then bought again', async () => {
    const { db, elin, maja, buy, tick, putAway, stockOf, wait } = openShop()
    const item_id = buy('Mjölk')
    const seen = lastSeq(db)
    wait(5)
    await putAway(elin, [{ item_id, amount: 1, unit: 'l' }])
    wait(5)
    tick(maja, item_id, seen)
    wait(1)
    await putAway(maja, [{ item_id, amount: 1, unit: 'l' }])

    expect(await stockOf('Mjölk')).toEqual([{ in: null, level: 'some', amounts: ['2 l'] }])
  })

  it('counts what was bought also when the item is kept, because somebody wanted more', async () => {
    const { db, elin, maja, list_id, household_id, deps, buy, putAway, stockOf, wait } = openShop()
    const item_id = buy('Mjölk')
    const seen = lastSeq(db)
    wait(5)
    const call = {
      deps,
      now: deps.now(),
      viewer: maja.viewer(),
      made: { at: at(5), seen: 'everything' as const },
      acting_for: null,
    }
    const amount = { did: 'amount' as const, part_id: newId(), amount: 2, unit: 'l' }
    writeItem(db, call, { id: list_id, household_id }, { item_id, deed: amount })
    const { changes } = await putAway(elin, [{ item_id, amount: 1, unit: 'l' }], {
      id: newId(),
      made_at: at(4),
      seen,
    })

    expect(changes.at(-1)?.item).toMatchObject({ removed: null, kept: { removal: { did: 'put_away' } } })
    expect(await stockOf('Mjölk')).toEqual([{ in: null, level: 'some', amounts: ['1 l'] }])
  })

  it('keeps it without a place when the place has been removed meanwhile', async () => {
    const shop = openShop()
    const { db, elin, maja, ask, buy, putAway, stockOf } = shop
    const place_id = await placeIn(shop, 'Skafferiet')
    const item_id = buy('Mjölk')
    const seen = lastSeq(db)
    await ask(elin, 'remove_place', { place_id })
    await putAway(maja, [{ item_id, place_id, amount: 1, unit: 'l' }], { id: newId(), made_at: at(0), seen })

    expect(await stockOf('Mjölk')).toEqual([{ in: null, level: 'some', amounts: ['1 l'] }])
  })
})

describe('which thing it becomes', () => {
  const rowOf = (db: House['db'], id: string) => db.select().from(item).where(eq(item.id, id)).get()

  it('ties the item to the thing, also one that was made just now', async () => {
    const { db, elin, buy, putAway } = openShop()
    const item_id = buy('Mjölk')
    expect(rowOf(db, item_id)?.thing_id).toBeNull()
    const { changes } = await putAway(elin, [{ item_id, skip_pantry: true }])

    expect(changes.map(({ kind }) => kind)).toEqual(['thing', 'item'])
    expect(rowOf(db, item_id)?.thing_id).toBe(changes[0]?.id)
    expect(changes[1]?.item?.thing_id).toBe(changes[0]?.id)
  })

  it('ties the item to the thing whose name it was given', async () => {
    const { db, elin, add, buy, inList, callBy, putAway } = openShop()
    const item_id = buy('Mölk')
    const { changes } = await add({ name: 'Mjölk' })
    writeItem(db, callBy(elin), inList, { item_id, deed: { did: 'details', name: 'Mjölk' } })
    await putAway(elin, [{ item_id }])

    expect(rowOf(db, item_id)?.thing_id).toBe(changes[0]?.id)
  })

  it('is one for two items with names of the same thing, and not one of another household', async () => {
    const { deps, sten, elin, ask, add, buy, putAway, stockOf } = openShop()
    const other_id = makeHousehold(deps, { runs: [sten] })
    await ask(sten, 'add_things', { household_id: other_id, things: [{ name: 'Ris' }] })
    const items = [buy('Ris'), buy('Grötris')]
    await add({ name: 'Grötris', other_names: ['Ris'] })
    await putAway(
      elin,
      items.map((item_id) => ({ item_id, amount: 1, unit: 'kg' })),
    )

    expect(await stockOf('Grötris')).toEqual([{ in: null, level: 'some', amounts: ['2 kg'] }])
    expect(await stockOf('Ris')).toBeUndefined()
  })

  it('refuses to put away again what the person knows is put away', async () => {
    const { elin, buy, putAway, answerTo, list_id, stockOf } = openShop()
    const item_id = buy('Mjölk')
    const items = [{ item_id, amount: 1, unit: 'l' }]
    await putAway(elin, items)

    expect(await answerTo(elin, 'put_away', { list_id, items })).toBe('conflict')
    expect(await stockOf('Mjölk')).toEqual([{ in: null, level: 'some', amounts: ['1 l'] }])
  })

  it('goes to the thing of the item also when the thing has got another name', async () => {
    const { ask, elin, add, buy, putAway, stockOf } = openShop()
    const { changes } = await add({ name: 'Ris' })
    const item_id = buy('Ris')
    await ask(elin, 'update_thing', { thing_id: changes[0]?.id ?? '', name: 'Grötris' })
    await putAway(elin, [{ item_id, amount: 1, unit: 'kg' }])

    expect(await stockOf('Grötris')).toMatchObject([{ amounts: ['1 kg'] }])
    expect(await stockOf('Ris')).toBeUndefined()
  })

  it('counts it again when it was kept, and somebody who knows that puts it away', async () => {
    const { db, elin, maja, ask, buy, putAway, stockOf, wait } = openShop()
    const item_id = buy('Mjölk')
    const seen = lastSeq(db)
    wait(5)
    await ask(maja, 'add_comment', { item_id, text: 'Två!' })
    await putAway(elin, [{ item_id, amount: 1, unit: 'l' }], { id: newId(), made_at: at(3), seen })
    expect(rowOf(db, item_id)?.removed_at).toBeNull()
    wait(60)
    await putAway(maja, [{ item_id, amount: 2, unit: 'l' }])

    expect(rowOf(db, item_id)?.removed_at).not.toBeNull()
    expect(await stockOf('Mjölk')).toMatchObject([{ amounts: ['3 l'] }])
  })

  it('counts it again after a tick also when the clock of the phone is slow', async () => {
    const { db, elin, maja, list_id, ask, buy, putAway, stockOf, wait } = openShop()
    const item_id = buy('Mjölk')
    wait(60)
    await putAway(elin, [{ item_id, amount: 1, unit: 'l' }])
    const seen = lastSeq(db)
    wait(5)
    const slow = (minute: number, seq: number) => ({ id: newId(), made_at: at(minute), seen: seq })
    const ticked = await ask(maja, 'tick_item', { list_id, item_id, change: slow(2, seen) })
    await putAway(maja, [{ item_id, amount: 1, unit: 'l' }], slow(3, ticked.seen))

    expect(await stockOf('Mjölk')).toMatchObject([{ amounts: ['2 l'] }])
  })

  it('puts away also when the list has been deleted meanwhile', async () => {
    const { db, elin, maja, list_id, ask, answerTo, buy, putAway, stockOf } = openShop()
    const item_id = buy('Mjölk')
    const seen = lastSeq(db)
    await ask(elin, 'delete_list', { list_id })
    const items = [{ item_id, amount: 1, unit: 'l' }]
    expect(await answerTo(maja, 'put_away', { list_id, items })).toBe('deleted')
    const { changes } = await putAway(maja, items, { id: newId(), made_at: at(0), seen })

    expect(await stockOf('Mjölk')).toMatchObject([{ amounts: ['1 l'] }])
    expect(changes.map(({ kind }) => kind)).toEqual(['thing', 'item', 'list_gone'])
  })

  it('counts it once whichever comes first, unless it was ticked off between', async () => {
    const { db, elin, maja, buy, tick, putAway, stockOf, wait } = openShop()
    const [once, again] = [buy('Mjölk'), buy('Smör')]
    const seen = lastSeq(db)
    wait(10)
    tick(maja, again, seen)
    wait(10)
    const items = [once, again].map((item_id) => ({ item_id, amount: 1, unit: 'kg' }))
    await putAway(elin, items)
    await putAway(maja, items, { id: newId(), made_at: at(5), seen })

    expect(await stockOf('Mjölk')).toMatchObject([{ amounts: ['1 kg'] }])
    expect(await stockOf('Smör')).toMatchObject([{ amounts: ['2 kg'] }])
  })
})

describe('what another app needs', () => {
  const withNeed = () => {
    const shop = openShop()
    const { deps, db, elin, list_id, household_id, buy } = shop
    const item_id = buy('Kikärtor')
    db.insert(needSet)
      .values({ id: 'set', list_id, app_key: 'app', app_name: 'Sage Burner', replaced_at: at(0) })
      .run()
    const call = {
      deps,
      now: deps.now(),
      viewer: elin.viewer(),
      made: { at: at(0), seen: 'everything' as const },
      acting_for: null,
    }
    const by = { ...authorOf(db, call), account_id: elin.id }
    const need = { id: 'need', seq: 1, kind: 'need' as const, by, at: at(0), amount: 500, unit: 'g' }
    const deed = {
      did: 'needs' as const,
      parts: [{ ...need, label: 'Hummus', url: null }],
      drops: [],
      needs_more: true,
    }
    writeItem(
      db,
      call,
      { id: list_id, household_id },
      { item_id, deed },
      new Map([['need', { need_set_id: 'set', need_key: 'chickpeas' }]]),
    )

    return { ...shop, item_id }
  }

  it.each([
    { how: 'with an amount', put: { amount: 1, unit: 'kg' }, settled: [] },
    { how: 'without an amount', put: {}, settled: [{ amount: 500, unit: 'g' }] },
    { how: 'past the pantry', put: { skip_pantry: true }, settled: [{ amount: 500, unit: 'g' }] },
    {
      how: 'in a unit that does not convert',
      put: { amount: 2, unit: 'burk' },
      settled: [{ amount: 500, unit: 'g' }],
    },
    { how: 'with less than was needed', put: { amount: 200, unit: 'g' }, settled: [] },
  ])('is settled only when the pantry does not count it: put away $how', async ({ put, settled }) => {
    const { db, elin, item_id, putAway } = withNeed()
    await putAway(elin, [{ item_id, ...put }])

    expect(db.select().from(needBought).all()).toMatchObject(settled)
    expect(db.select().from(needBought).all()).toHaveLength(settled.length)
    expect(readItems(db, [item_id], null)).toMatchObject([{ removed: { did: 'put_away' } }])
    expect(db.select().from(change).all().at(-1)).toMatchObject({ kind: 'item', did: 'put_away' })
  })

  it('is settled for what the pantry does not get when only a part goes there', async () => {
    const { db, elin, item_id, putAway } = withNeed()
    const { changes } = await putAway(elin, [
      { item_id, amount: 200, unit: 'g' },
      { item_id, skip_pantry: true },
    ])

    expect(db.select().from(needBought).all()).toMatchObject([{ amount: 300, unit: 'g' }])
    expect(changes.at(-1)?.item).toMatchObject({ bought: [{ amount: 300 }], to_buy: [] })
  })

  it('is settled once, and not when it has been put away already', async () => {
    const { db, elin, maja, item_id, putAway, wait } = withNeed()
    const seen = lastSeq(db)
    wait(5)
    await putAway(elin, [{ item_id }])
    await putAway(maja, [{ item_id }], { id: newId(), made_at: at(3), seen })

    expect(db.select().from(needBought).all()).toHaveLength(1)
    expect(db.select().from(bought).all()).toHaveLength(1)
  })

  it('is not settled when the item is kept, since somebody changed it', async () => {
    const { db, elin, maja, list_id, household_id, deps, item_id, putAway, wait } = withNeed()
    const seen = lastSeq(db)
    wait(5)
    const call = {
      deps,
      now: deps.now(),
      viewer: maja.viewer(),
      made: { at: at(5), seen: 'everything' as const },
      acting_for: null,
    }
    const deed = { did: 'amount' as const, part_id: newId(), amount: 1, unit: 'kg' }
    writeItem(db, call, { id: list_id, household_id }, { item_id, deed })
    await putAway(elin, [{ item_id }], { id: newId(), made_at: at(4), seen })

    expect(db.select().from(needBought).all()).toEqual([])
    expect(db.select().from(bought).all()).toEqual([])
  })

  it('is settled when a kept item is put away again past the pantry', async () => {
    const { db, elin, maja, ask, item_id, putAway, wait } = withNeed()
    const seen = lastSeq(db)
    wait(5)
    await ask(maja, 'add_comment', { item_id, text: 'Hej' })
    await putAway(elin, [{ item_id, skip_pantry: true }], { id: newId(), made_at: at(3), seen })
    expect(db.select().from(needBought).all()).toEqual([])
    await putAway(elin, [{ item_id, skip_pantry: true }])

    expect(db.select().from(needBought).all()).toMatchObject([{ amount: 500, item_id }])
    expect(db.select().from(bought).all()).toHaveLength(1)
  })

  it('is settled when the first skipped the pantry and the second takes it off without knowing', async () => {
    const { db, elin, maja, ask, item_id, putAway, stockOf, wait } = withNeed()
    const seen = lastSeq(db)
    wait(5)
    const { seen: later } = await ask(maja, 'add_comment', { item_id, text: 'Hej' })
    await putAway(elin, [{ item_id, skip_pantry: true }], { id: newId(), made_at: at(3), seen })
    const late = { id: newId(), made_at: at(5), seen: later }
    await putAway(maja, [{ item_id, amount: 500, unit: 'g' }], late)

    expect(readItems(db, [item_id], null)).toMatchObject([{ removed: { did: 'put_away' }, to_buy: [] }])
    expect(await stockOf('Kikärtor')).toEqual([])
    expect(db.select().from(needBought).all()).toMatchObject([{ amount: 500 }])
  })

  it('uses the density to tell if the pantry counts it', async () => {
    const { db, elin, add, item_id, putAway } = withNeed()
    await add({ name: 'Kikärtor', grams_per_dl: 80 })
    await putAway(elin, [{ item_id, amount: 2, unit: 'dl' }])

    expect(db.select().from(needBought).all()).toEqual([])
  })
})
