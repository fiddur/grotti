import type { AddedItem, Change, ChangeStamp, Item, ItemWrite, Thing, ThingDeed } from '@grotti/shared'

import { ItemSchema, ThingSchema } from '@grotti/shared/schemas'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { SignedInCall } from '../gateway/handler.ts'
import type { Someone } from '../testing/people.ts'

import { change, item, itemPart, needBought, needSet, thing } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { seedEkbacken } from '../testing/ekbacken.ts'
import { testDeps } from '../testing/harness.ts'
import { makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { authorOf } from './authors.ts'
import { readItems } from './items.ts'
import { readThings } from './things.ts'
import { changeThing, createThing, writeItem } from './writes.ts'

const NOW = new Date('2026-12-27T12:00:00.000Z')

const setup = () => {
  const deps = testDeps({}, { now: () => NOW })
  const { db } = deps
  const [anna, olle] = [makePerson(deps, 'Anna'), makePerson(deps, 'Olle')]
  const household_id = makeHousehold(deps, { runs: [anna], members: [olle] })
  const list = { id: makeList(deps, { maker: anna, household_id }), household_id }

  const callBy = (who: Someone, made?: Pick<ChangeStamp, 'made_at' | 'seen'>): SignedInCall => ({
    deps,
    now: NOW,
    viewer: who.viewer(),
    made: { at: made?.made_at ?? NOW.toISOString(), seen: made?.seen ?? 'everything' },
    acting_for: null,
  })
  const write = (who: Someone, wanted: ItemWrite, made?: Pick<ChangeStamp, 'made_at' | 'seen'>) =>
    writeItem(db, callBy(who, made), list, wanted)
  const act = (who: Someone, id: string, deed: ThingDeed, made?: Pick<ChangeStamp, 'made_at' | 'seen'>) =>
    changeThing(db, callBy(who, made), id, deed)

  return { deps, db, anna, olle, household_id, list, callBy, write, act }
}

const milk: AddedItem = {
  did: 'added',
  id: 'milk',
  name: 'Mjölk',
  thing_id: null,
  section_id: null,
  part: { id: 'part-1', kind: 'added', amount: 1, unit: 'l', label: null, url: null },
}

const itemIn = ({ item: found }: Change): Item => {
  if (found === null) throw new Error('The change has no item')

  return found
}

const thingIn = ({ thing: found }: Change): Thing => {
  if (found === null) throw new Error('The change has no thing')

  return found
}

const refusalOf = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    return refusalIn(error)?.error
  }

  return undefined
}

describe('writing an item', () => {
  it('saves everything there is on it', () => {
    const { db, anna, olle, write } = setup()
    write(anna, { deed: milk })
    write(olle, {
      deed: {
        ...milk,
        id: 'milk-2',
        part: { ...milk.part, id: 'part-2', kind: 'recipe', amount: 7, unit: 'dl', label: 'Gröt' },
      },
    })
    write(olle, { item_id: 'milk-2', deed: { did: 'commented', comment_id: 'c', text: 'Laktosfri' } })
    write(anna, { item_id: 'milk', deed: { did: 'details', name: 'Havremjölk' } })
    const last = itemIn(write(olle, { item_id: 'milk', deed: { did: 'ticked' } }))

    expect(ItemSchema.strict().parse(last)).toEqual(last)
    expect(last).toMatchObject({
      id: 'milk',
      name: 'Havremjölk',
      also_ids: ['milk-2'],
      total: [{ amount: 1.7, unit: 'l' }],
      to_buy: [{ amount: 1.7, unit: 'l' }],
      ticks: [{ by: { name: 'Olle' } }],
      comments: [{ text: 'Laktosfri' }],
    })
    expect(last.touches.map(({ did }) => did).toSorted()).toEqual(['details', 'ticked'])
    expect(readItems(db, ['milk'], null)).toEqual([last])
  })

  it('logs each change with what was done', () => {
    const { db, anna, olle, write } = setup()
    write(anna, { deed: milk })
    write(olle, { deed: { ...milk, id: 'milk-2', part: { ...milk.part, id: 'part-2' } } })
    write(anna, { item_id: 'milk', deed: { did: 'removed' } })

    expect(db.select().from(change).all()).toMatchObject([
      { kind: 'item', object_id: 'milk', did: 'added', amount: 1, unit: 'l' },
      { kind: 'item', object_id: 'milk', did: 'added' },
      { kind: 'item', object_id: 'milk', did: 'removed' },
    ])
  })

  it('keeps what somebody else changed, also after it has been saved', () => {
    const { anna, olle, write } = setup()
    const { seq } = write(anna, { deed: milk })
    write(olle, { item_id: 'milk', deed: { did: 'removed' } })
    const late = { made_at: '2026-12-27T11:00:00.000Z', seen: seq }
    const kept = itemIn(write(anna, { item_id: 'milk', deed: { did: 'ticked' } }, late))

    expect(kept).toMatchObject({
      removed: null,
      kept: { removal: { by: { name: 'Olle' } }, because: [{ by: { name: 'Anna' }, did: 'ticked' }] },
    })

    const chosen = itemIn(write(olle, { item_id: 'milk', deed: { did: 'kept' } }))
    expect(chosen).toMatchObject({ kept: null, removed: null, removals: [] })
  })

  it('does not touch another list, whatever id is sent', () => {
    const { deps, db, anna, olle, callBy, write } = setup()
    write(anna, { deed: milk })
    write(anna, { item_id: 'milk', deed: { did: 'commented', comment_id: 'c', text: 'Hej' } })
    const other = { id: makeList(deps, { maker: olle }), household_id: null }
    const writeOther = (wanted: ItemWrite) => () => writeItem(db, callBy(olle), other, wanted)
    const before = readItems(db, ['milk'], null)

    expect(refusalOf(writeOther({ deed: milk }))).toBe('bad_request')
    expect(refusalOf(writeOther({ item_id: 'milk', deed: { did: 'removed' } }))).toBe('not_found')
    expect(refusalOf(writeOther({ deed: { ...milk, id: 'other' } }))).toBe('bad_request')
    writeOther({ deed: { ...milk, id: 'other', part: { ...milk.part, id: 'other-part' } } })()
    const comment: ItemWrite = { item_id: 'other', deed: { did: 'commented', comment_id: 'c', text: 'Nej' } }
    expect(refusalOf(writeOther(comment))).toBe('bad_request')
    expect(readItems(db, ['milk'], null)).toEqual(before)
  })

  it('shows the address of a private recipe only to who added it', () => {
    const { db, anna, olle, list, callBy } = setup()
    const url = 'https://recept.example.org/1'
    const deed: AddedItem = { ...milk, part: { ...milk.part, kind: 'recipe', label: 'Gröt', url } }
    const extras = new Map([['part-1', { url_private: true }]])
    const urlsIn = ({ parts }: Item) => parts.map((part) => part.url)

    expect(urlsIn(itemIn(writeItem(db, callBy(anna), list, { deed }, extras)))).toEqual([url])
    const ticked = writeItem(db, callBy(olle), list, { item_id: 'milk', deed: { did: 'ticked' } })
    expect(urlsIn(itemIn(ticked))).toEqual([null])
    expect(readItems(db, ['milk'], null).flatMap(urlsIn)).toEqual([null])
    expect(readItems(db, ['milk'], anna).flatMap(urlsIn)).toEqual([url])
  })

  it('takes what is at home and what has been bought off what an app needs', () => {
    const { db, anna, household_id, list, callBy, write } = setup()
    createThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
    changeThing(db, callBy(anna), 'rice', {
      did: 'counted',
      place_id: null,
      level: 'some',
      amount: 1,
      unit: 'kg',
    })
    write(anna, { deed: { ...milk, id: 'rice-item', name: 'Ris', thing_id: 'rice' } })
    const by = authorOf(db, callBy(anna)).id
    const at = NOW.toISOString()
    db.insert(needSet)
      .values({ id: 'set', list_id: list.id, app_key: 'app', app_name: 'Sage Burner', replaced_at: at })
      .run()
    db.update(itemPart)
      .set({ kind: 'need', need_set_id: 'set', need_key: 'k', amount: 8, unit: 'kg' })
      .where(eq(itemPart.item_id, 'rice-item'))
      .run()
    db.insert(needBought)
      .values({ id: 'b', need_set_id: 'set', need_key: 'k', by, at, amount: 5, unit: 'kg' })
      .run()

    expect(readItems(db, ['rice-item'], null)).toMatchObject([
      { total: [{ amount: 8, unit: 'kg' }], to_buy: [{ amount: 2, unit: 'kg' }], bought: [{ amount: 5 }] },
    ])
  })
})

describe('writing a thing', () => {
  it('saves everything there is on it', () => {
    const { db, anna, olle, household_id, callBy, act } = setup()
    createThing(db, callBy(anna), household_id, {
      id: 'rice',
      name: 'Grötris',
      other_names: ['Rundkornigt ris'],
    })
    act(anna, 'rice', { did: 'counted', place_id: null, level: 'some', amount: 1, unit: 'kg', spot: 'R2' })
    act(olle, 'rice', { did: 'put_away', place_id: null, added_id: 'a', amount: 5, unit: 'dl' })
    act(olle, 'rice', { did: 'commented', comment_id: 'c', text: 'Till jul' })
    const last = thingIn(act(anna, 'rice', { did: 'details', details: { grams_per_dl: 80 } }))

    expect(ThingSchema.strict().parse(last)).toEqual(last)
    expect(last).toMatchObject({
      other_names: ['Rundkornigt ris'],
      stock: [{ level: 'some', amounts: [{ amount: 1.4, unit: 'kg' }], spot: 'R2' }],
      comments: [{ text: 'Till jul' }],
    })
    expect(readThings(db, ['rice'])).toEqual([last])
  })

  it('remembers a place that was used up until somebody knows it', () => {
    const { db, anna, olle, household_id, callBy, act } = setup()
    const { seq } = createThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
    const used = thingIn(act(olle, 'rice', { did: 'used_up', place_id: null }))
    expect(used).toMatchObject({ stock: [{ level: 'out', used_up: { by: { name: 'Olle' } } }] })
    expect(readThings(db, ['rice'])).toEqual([used])

    const late = { made_at: '2026-12-27T11:00:00.000Z', seen: seq }
    const put: ThingDeed = { did: 'put_away', place_id: null, added_id: 'a', amount: 1, unit: 'kg' }
    expect(thingIn(act(anna, 'rice', put, late))).toMatchObject({
      kept: { removal: { did: 'used_up' } },
      stock: [{ level: 'some', used_up: null }],
    })
  })

  it('refuses an id that is used, and a thing that does not exist', () => {
    const { db, anna, household_id, callBy, act } = setup()
    const create = () => createThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
    create()

    expect(refusalOf(create)).toBe('bad_request')
    expect(refusalOf(() => act(anna, 'gone', { did: 'removed' }))).toBe('not_found')
  })
})

it('reads every item and thing of the example household', () => {
  const deps = testDeps()
  seedEkbacken(deps)
  const { db } = deps
  const items = readItems(
    db,
    db
      .select()
      .from(item)
      .all()
      .map(({ id }) => id),
    null,
  )
  const things = readThings(
    db,
    db
      .select()
      .from(thing)
      .all()
      .map(({ id }) => id),
  )

  for (const one of items) expect(ItemSchema.strict().parse(one)).toEqual(one)
  for (const one of things) expect(ThingSchema.strict().parse(one)).toEqual(one)
  expect(items.find(({ name }) => name === 'Mjölk')?.total).toEqual([{ amount: 1.7, unit: 'l' }])
})
