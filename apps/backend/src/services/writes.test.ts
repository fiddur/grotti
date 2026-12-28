import type { AddedItem, Change, ChangeStamp, Item, ItemWrite, Thing, ThingDeed } from '@grotti/shared'

import { ItemSchema, ThingSchema } from '@grotti/shared/schemas'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { SignedInCall } from '../gateway/handler.ts'
import type { Someone } from '../testing/people.ts'

import { change, item, itemPart, needBought, needSet, place, section, thing } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { seedEkbacken } from '../testing/ekbacken.ts'
import { testDeps } from '../testing/harness.ts'
import { makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { authorOf } from './authors.ts'
import { readItems } from './items.ts'
import { readThings, thingNamed } from './things.ts'
import { addThing, changeThing, writeItem } from './writes.ts'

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
    addThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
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

describe('what goes in an item', () => {
  const needOf = (id: string, by: Item['added_by'], label: string): Item['parts'][number] => ({
    id,
    seq: 1,
    kind: 'need',
    by,
    at: NOW.toISOString(),
    amount: 2,
    unit: 'dl',
    label,
    url: null,
  })
  const withNeeds = () => {
    const all = setup()
    const { db, anna, list, callBy, write } = all
    const set = {
      id: 'set',
      list_id: list.id,
      app_key: 'app',
      app_name: 'App',
      replaced_at: NOW.toISOString(),
    }
    db.insert(needSet).values(set).run()
    const { added_by } = itemIn(write(anna, { deed: milk }))
    const extras = new Map([['need-1', { need_set_id: 'set', need_key: 'k' }]])
    const needs = (list_item: string, part: Item['parts'][number]) =>
      writeItem(
        db,
        callBy(anna),
        list,
        { item_id: list_item, deed: { did: 'needs', parts: [part], drops: [], needs_more: true } },
        extras,
      )

    return { ...all, added_by, needs }
  }

  it('has the new name of what an app needs it for', () => {
    const { added_by, needs } = withNeeds()
    needs('milk', needOf('need-1', added_by, 'Hummus på torsdag'))
    const { parts } = itemIn(needs('milk', needOf('need-1', added_by, 'Hummus på fredag')))

    expect(parts.map(({ label }) => label)).toEqual(['Hummus på fredag', null])
  })

  it('can be changed by anyone, and is still needed by the same app', () => {
    const { db, anna, olle, added_by, needs, write } = withNeeds()
    needs('milk', needOf('need-1', added_by, 'Gröt'))
    const needsIn = () =>
      db
        .select()
        .from(itemPart)
        .where(eq(itemPart.id, 'need-1'))
        .all()
        .map(({ need_set_id }) => need_set_id)

    for (const deed of [
      { did: 'ticked' },
      { did: 'commented', comment_id: 'c', text: 'Hej' },
      { did: 'cleared' },
    ] as const) {
      write(olle, { item_id: 'milk', deed })
      expect(needsIn()).toEqual(['set'])
    }
    expect(readItems(db, ['milk'], anna)).toMatchObject([{ removed: { by: { name: 'Olle' } } }])
  })

  it('is never a part of another item', () => {
    const { db, anna, added_by, needs, write } = withNeeds()
    write(anna, { deed: { ...milk, id: 'egg', name: 'Ägg', part: { ...milk.part, id: 'egg-part' } } })
    needs('milk', needOf('need-1', added_by, 'Gröt'))
    const before = readItems(db, ['milk'], null)

    expect(refusalOf(() => needs('egg', needOf('need-1', added_by, 'Gröt')))).toBe('bad_request')
    expect(refusalOf(() => needs('egg', needOf('part-1', added_by, 'Gröt')))).toBe('bad_request')
    expect(refusalOf(() => needs('milk', needOf('part-1', added_by, 'Gröt')))).toBe('bad_request')
    expect(readItems(db, ['milk'], null)).toEqual(before)
  })

  it('does not count what is on a thing that has been removed from the pantry', () => {
    const { db, anna, household_id, added_by, needs, callBy, write, act } = withNeeds()
    addThing(db, callBy(anna), household_id, { id: 'milk-thing', name: 'Mjölk' })
    act(anna, 'milk-thing', { did: 'put_away', place_id: null, added_id: 'a', amount: 1, unit: 'dl' })
    write(anna, { deed: { ...milk, id: 'm2', thing_id: 'milk-thing', part: { ...milk.part, id: 'p2' } } })
    write(anna, {
      item_id: 'milk',
      deed: { did: 'needs', parts: [], drops: ['part-1', 'p2'], needs_more: false },
    })
    needs('milk', needOf('need-1', added_by, 'Gröt'))
    const toBuy = () => readItems(db, ['milk'], null).map(({ to_buy }) => to_buy)

    expect(toBuy()).toEqual([[{ amount: 1, unit: 'dl' }]])
    act(anna, 'milk-thing', { did: 'removed' })
    expect(toBuy()).toEqual([[{ amount: 2, unit: 'dl' }]])
  })

  it('gives an item a new number when the pantry changes what is left to buy of it', () => {
    const { db, anna, household_id, added_by, needs, callBy, write, act } = withNeeds()
    addThing(db, callBy(anna), household_id, { id: 'milk-thing', name: 'Mjölk' })
    write(anna, { deed: { ...milk, id: 'm2', thing_id: 'milk-thing', part: { ...milk.part, id: 'p2' } } })
    write(anna, {
      item_id: 'milk',
      deed: { did: 'needs', parts: [], drops: ['part-1', 'p2'], needs_more: false },
    })
    needs('milk', needOf('need-1', added_by, 'Gröt'))
    const put = (amount: number) =>
      act(anna, 'milk-thing', { did: 'put_away', place_id: null, added_id: `a${amount}`, amount, unit: 'dl' })
    const milkNow = () => readItems(db, ['milk'], null).map(({ seq, to_buy }) => ({ seq, to_buy }))

    const first = put(1)
    expect(milkNow()).toEqual([{ seq: first.seq + 1, to_buy: [{ amount: 1, unit: 'dl' }] }])
    expect(db.select().from(change).all().at(-1)).toMatchObject({
      seq: first.seq + 1,
      kind: 'item',
      object_id: 'milk',
      did: null,
    })

    const second = put(5)
    expect(milkNow()).toEqual([{ seq: second.seq + 1, to_buy: [] }])
    const third = put(6)
    expect(milkNow()).toEqual([{ seq: second.seq + 1, to_buy: [] }])
    expect(db.select().from(change).all().at(-1)?.seq).toBe(third.seq)
  })
})

describe('places, sections and things that are not there', () => {
  const late = { made_at: '2026-12-27T11:00:00.000Z', seen: 0 }
  const withHouseholds = () => {
    const all = setup()
    const { deps, db, anna, olle, household_id, callBy } = all
    const other_id = makeHousehold(deps, { runs: [olle] })
    for (const [id, owner] of [
      ['own', household_id],
      ['other', other_id],
    ] as const) {
      db.insert(place)
        .values({ id: `${id}-place`, household_id: owner, name: id, position: 0 })
        .run()
      db.insert(section)
        .values({ id: `${id}-section`, household_id: owner, name: id, position: 0 })
        .run()
      addThing(db, callBy(anna), owner, { id: `${id}-thing`, name: id })
    }

    return all
  }

  it.each(['other', 'gone'])('are refused, or left out when a phone sends them late: %s', (whose) => {
    const { db, anna, household_id, callBy, write, act } = withHouseholds()
    const add = (id: string, more: Partial<AddedItem>): ItemWrite => ({
      deed: { ...milk, id, name: id, part: { ...milk.part, id: `${id}-part` }, ...more },
    })
    const in_section = { section_id: `${whose}-section` }
    const of_thing = { thing_id: `${whose}-thing` }
    const put: ThingDeed = {
      did: 'put_away',
      place_id: `${whose}-place`,
      added_id: 'a',
      amount: 1,
      unit: null,
    }

    write(anna, add('milk', {}))
    expect(refusalOf(() => write(anna, add('a', in_section)))).toBe('not_found')
    expect(refusalOf(() => write(anna, add('b', of_thing)))).toBe('not_found')
    const renamed: ItemWrite = { item_id: 'milk', deed: { did: 'details', ...in_section } }
    expect(refusalOf(() => write(anna, renamed))).toBe('not_found')
    expect(refusalOf(() => act(anna, 'own-thing', { did: 'details', details: in_section }))).toBe('not_found')
    expect(refusalOf(() => act(anna, 'own-thing', put))).toBe('not_found')
    const create = () =>
      addThing(db, callBy(anna), household_id, { id: 'new', name: 'x', details: in_section })
    expect(refusalOf(create)).toBe('not_found')

    expect(itemIn(write(anna, add('c', { ...in_section, ...of_thing }), late))).toMatchObject({
      section_id: null,
      thing_id: null,
    })
    expect(thingIn(act(anna, 'own-thing', put, late))).toMatchObject({
      usual_place_id: null,
      stock: [{ place_id: null, amounts: [{ amount: 1 }] }],
    })
  })

  it('leave what is there when a late change names one that is gone', () => {
    const { anna, write, act } = withHouseholds()
    write(anna, { deed: { ...milk, section_id: 'own-section' } })
    const details = { section_id: 'own-section', usual_place_id: 'own-place' }
    act(anna, 'own-thing', { did: 'details', details })
    const gone = { section_id: 'gone', usual_place_id: 'gone' }

    const renamed: ItemWrite = {
      item_id: 'milk',
      deed: { did: 'details', name: 'Lättmjölk', section_id: 'gone' },
    }
    expect(itemIn(write(anna, renamed, late))).toMatchObject({ section_id: 'own-section' })
    expect(thingIn(act(anna, 'own-thing', { did: 'details', details: gone }, late))).toMatchObject(details)
  })

  it('never lead to something else being used up or counted', () => {
    const { anna, act } = withHouseholds()
    const deeds: ThingDeed[] = [
      { did: 'used_up', place_id: 'other-place' },
      { did: 'kept_there', place_id: 'other-place' },
      { did: 'counted', place_id: 'other-place', level: 'out', amount: null, unit: null },
      {
        did: 'moved',
        from_place_id: 'other-place',
        to_place_id: null,
        added_id: 'm',
        amount: null,
        unit: null,
      },
      { did: 'place_removed', place_id: 'other-place', added_id: 'm' },
    ]

    for (const deed of deeds) expect(refusalOf(() => act(anna, 'own-thing', deed, late))).toBe('not_found')
  })

  it('are used when they belong to the household', () => {
    const { anna, write, act } = withHouseholds()
    const own = { section_id: 'own-section', thing_id: 'own-thing' }

    expect(itemIn(write(anna, { deed: { ...milk, ...own } }))).toMatchObject(own)
    const details = { section_id: 'own-section', usual_place_id: 'own-place' }
    expect(thingIn(act(anna, 'own-thing', { did: 'details', details }))).toMatchObject(details)
  })

  it('lets go of a place that is taken away', () => {
    const { db, anna, act } = withHouseholds()
    const put = { did: 'put_away', place_id: 'own-place', added_id: 'a', amount: 1, unit: null } as const
    act(anna, 'own-thing', put)
    act(anna, 'own-thing', { did: 'place_removed', place_id: 'own-place', added_id: 'm' })
    db.delete(place).where(eq(place.id, 'own-place')).run()

    expect(readThings(db, ['own-thing'])).toMatchObject([
      { usual_place_id: null, stock: [{ place_id: null, amounts: [{ amount: 1 }] }] },
    ])
  })
})

it('lets a phone with a slow clock change what its owner had seen', () => {
  const { db, list, anna, olle, callBy } = setup()
  const rename = (who: Someone, minute: number, name: string, made_at: string, seen: number) => {
    const call = { ...callBy(who, { made_at, seen }), now: new Date(NOW.getTime() + minute * 60_000) }

    return writeItem(db, call, list, { item_id: 'milk', deed: { did: 'details', name } })
  }
  const { seq: added } = writeItem(db, callBy(anna), list, { deed: milk })
  const { seq: seen } = rename(olle, 5, 'Havremjölk', '2026-12-27T12:05:00.000Z', added)

  const slow = '2026-12-27T12:04:00.000Z'
  expect(itemIn(rename(anna, 6, 'Aptus', slow, added)).name).toBe('Havremjölk')
  expect(itemIn(rename(anna, 6, 'Aptus', slow, seen)).name).toBe('Aptus')
})

it('does not believe that someone has seen more than there is, after the server was restored from a backup', () => {
  const { anna, olle, write } = setup()
  const { seq } = write(anna, { deed: milk })
  write(olle, { item_id: 'milk', deed: { did: 'commented', comment_id: 'comment-1', text: 'Laktosfri' } })

  const late = write(
    anna,
    { item_id: 'milk', deed: { did: 'removed' } },
    { made_at: NOW.toISOString(), seen: seq + 50 },
  )

  expect(itemIn(late)).toMatchObject({ removed: null, kept: { because: [{ did: 'commented' }] } })
})

it('keeps the order of what a phone with a slow clock sends', () => {
  const { db, list, household_id, anna, olle, callBy } = setup()
  const later = new Date(NOW.getTime() + 600_000)
  addThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
  const { seq: seen } = writeItem(db, { ...callBy(olle), now: later }, list, { deed: milk })
  let second = 0
  const slowCall = () => {
    second += 1
    const made_at = new Date(NOW.getTime() + second * 1000).toISOString()

    return { ...callBy(anna, { made_at, seen }), now: new Date(NOW.getTime() + 900_000) }
  }
  const rename = (name: string) =>
    itemIn(writeItem(db, slowCall(), list, { item_id: 'milk', deed: { did: 'details', name } })).name
  const act = (deed: ThingDeed) => thingIn(changeThing(db, slowCall(), 'rice', deed)).stock
  const count = { did: 'counted', place_id: null, level: 'some', unit: 'dl' } as const

  expect([rename('Öl'), rename('Ale')]).toEqual(['Öl', 'Ale'])
  act({ ...count, amount: 5 })
  expect(act({ ...count, amount: 2 })).toMatchObject([{ amounts: [{ amount: 2 }] }])
  expect(act({ did: 'used_up', place_id: null })).toMatchObject([{ level: 'out' }])
  expect(act({ did: 'put_away', place_id: null, added_id: 'a', amount: 1, unit: 'dl' })).toMatchObject([
    { level: 'some', amounts: [{ amount: 1 }] },
  ])
})

it('forgets the text of a comment that is taken away, but not of another', () => {
  const { db, anna, household_id, callBy, write, act } = setup()
  addThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
  act(anna, 'rice', { did: 'commented', comment_id: 'on-rice', text: 'Hemligt ris' })
  write(anna, { deed: milk })
  write(anna, { item_id: 'milk', deed: { did: 'commented', comment_id: 'on-milk', text: 'Hemlig mjölk' } })
  const everything = () => JSON.stringify([db.select().from(change).all(), readThings(db, ['rice'])])

  write(anna, { item_id: 'milk', deed: { did: 'comment_deleted', comment_id: 'on-rice' } })
  expect(everything()).toContain('Hemligt ris')
  act(anna, 'rice', { did: 'comment_deleted', comment_id: 'on-rice' })
  expect(everything()).not.toContain('Hemligt ris')
  write(anna, { item_id: 'milk', deed: { did: 'comment_deleted', comment_id: 'on-milk' } })
  expect(everything()).not.toContain('Hemlig')
  expect(JSON.stringify(readItems(db, ['milk'], null))).not.toContain('Hemlig')
})

describe('writing a thing', () => {
  it('saves everything there is on it', () => {
    const { db, anna, olle, household_id, callBy, act } = setup()
    addThing(db, callBy(anna), household_id, {
      id: 'rice',
      name: 'Grötris',
      details: { other_names: ['Rundkornigt ris'] },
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
    const { seq } = addThing(db, callBy(anna), household_id, { id: 'rice', name: 'Ris' })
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
    const { deps, db, anna, household_id, callBy, act } = setup()
    const other = { id: makeHousehold(deps, { runs: [anna] }) }
    const addIn = (household: string, id: string) => () =>
      addThing(db, callBy(anna), household, { id, name: 'Ris' })
    addIn(household_id, 'rice')()
    addIn(household_id, 'rice-2')()

    expect(refusalOf(addIn(other.id, 'rice'))).toBe('bad_request')
    expect(refusalOf(addIn(other.id, 'rice-2'))).toBe('bad_request')
    expect(refusalOf(() => act(anna, 'gone', { did: 'removed' }))).toBe('not_found')
  })

  it('makes one thing of the same one added twice, and both ids work', () => {
    const { db, anna, olle, household_id, callBy, write, act } = setup()
    const add = (who: Someone, id: string, name: string, made?: Pick<ChangeStamp, 'made_at' | 'seen'>) =>
      addThing(db, callBy(who, made), household_id, { id, name })
    add(anna, 'rice', 'Grötris')
    act(anna, 'rice', { did: 'details', details: { other_names: ['Rundkornigt ris'] } })

    expect(add(olle, 'rice-2', 'rundkornigt  RIS')).toMatchObject({
      id: 'rice',
      thing: { id: 'rice', name: 'Grötris', other_names: ['Rundkornigt ris'], also_ids: ['rice-2'] },
    })
    expect(act(olle, 'rice-2', { did: 'commented', comment_id: 'c', text: 'Till jul' })).toMatchObject({
      id: 'rice',
      thing: { comments: [{ text: 'Till jul' }] },
    })
    expect(itemIn(write(anna, { deed: { ...milk, thing_id: 'rice-2' } })).thing_id).toBe('rice')
    expect(db.select().from(change).all()).toMatchObject([
      { object_id: 'rice', did: 'added', text: 'Grötris' },
      { object_id: 'rice', did: 'details' },
      { object_id: 'rice', did: 'added' },
      { object_id: 'rice', did: 'commented' },
      { object_id: 'milk' },
    ])
  })

  it('makes a new thing when the old one is known to be gone, and else marks the old one', () => {
    const { db, anna, olle, household_id, callBy, act } = setup()
    const add = (id: string, made?: Pick<ChangeStamp, 'made_at' | 'seen'>) =>
      addThing(db, callBy(olle, made), household_id, { id, name: 'Ris' })
    const { seq } = add('rice')
    act(anna, 'rice', { did: 'removed' })

    expect(add('unaware', { made_at: '2026-12-27T11:00:00.000Z', seen: seq })).toMatchObject({
      id: 'rice',
      thing: { removed: null, kept: { because: [{ did: 'added' }] } },
    })
    act(anna, 'rice', { did: 'removed' })
    expect(add('new').id).toBe('new')
  })

  it('finds a thing by any of its names, but not one that is removed', () => {
    const { deps, db, anna, household_id, callBy, act } = setup()
    const other_id = makeHousehold(deps, { runs: [anna] })
    const details = { other_names: ['Ris'] }
    addThing(db, callBy(anna), household_id, { id: 'a', name: 'Grötris', details })
    const named = (name: string) => thingNamed(db, household_id, name)

    expect(named(' ris')).toBe('a')
    expect(named('GRÖTRIS')).toBe('a')
    expect(named('Råris')).toBeNull()
    expect(thingNamed(db, other_id, 'Ris')).toBeNull()
    act(anna, 'a', { did: 'details', details: { other_names: ['Risgryn'] } })
    addThing(db, callBy(anna), household_id, { id: 'b', name: 'Ris' })
    act(anna, 'a', { did: 'details', details: { other_names: ['Ris'] } })
    expect(named('ris')).toBe('b')
    act(anna, 'b', { did: 'removed' })
    expect(named('Ris')).toBe('a')
    act(anna, 'a', { did: 'removed' })
    expect(named('Ris')).toBeNull()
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
