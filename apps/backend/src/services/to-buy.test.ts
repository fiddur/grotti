import type { AddedItem, Item, ThingDeed } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { SignedInCall } from '../gateway/handler.ts'
import type { InList } from './writes.ts'

import { change, list, needBought, needSet } from '../db/schema.ts'
import { testDeps } from '../testing/harness.ts'
import { makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { newId } from '../tokens.ts'
import { settleNeeds } from './bought.ts'
import { lastSeq } from './changes.ts'
import { readItems } from './items.ts'
import { addThing, changeThing, writeItem } from './writes.ts'

const setup = () => {
  const deps = testDeps()
  const { db } = deps
  const anna = makePerson(deps, 'Anna')
  const household_id = makeHousehold(deps, { runs: [anna] })
  const call: SignedInCall = {
    deps,
    now: deps.now(),
    viewer: anna.viewer(),
    made: { at: deps.now().toISOString(), seen: 'everything' },
    acting_for: null,
  }
  const groceries = { id: makeList(deps, { maker: anna, household_id }), household_id }
  const inSet = (need_key: string) => ({ need_set_id: 'set', need_key })
  const set = { id: 'set', app_key: 'app', app_name: 'App', replaced_at: deps.now().toISOString() }
  db.insert(needSet)
    .values({ ...set, list_id: groceries.id })
    .run()
  const put = (id: string, name: string, part: Partial<AddedItem['part']> = {}, on: InList = groceries) => {
    const part_id = part.id ?? newId()
    const added = { kind: 'added' as const, amount: 1, unit: 'kg', label: null, url: null }
    const deed = { did: 'added' as const, id, name, thing_id: null, section_id: null }
    const extras = part.kind === 'need' ? new Map([[part_id, inSet(part_id)]]) : undefined

    return writeItem(db, call, on, { deed: { ...deed, part: { ...added, ...part, id: part_id } } }, extras)
  }
  const one = (id: string): Item => {
    const [found] = readItems(db, [id], null)
    if (found === undefined) throw new Error(`There is no ${id}`)

    return found
  }
  const seqs = (...ids: string[]) => ids.map((id) => one(id).seq)

  return {
    deps,
    db,
    anna,
    household_id,
    call,
    groceries,
    put,
    one,
    seqs,
    add: (id: string, name: string, other_names: string[] = []) =>
      addThing(db, call, household_id, { id, name, details: { other_names } }),
    act: (id: string, deed: ThingDeed) => changeThing(db, call, id, deed),
  }
}

describe('items that have no thing', () => {
  it('get the new one that has their name, and a number of their own', () => {
    const { deps, db, anna, groceries, put, add, one } = setup()
    const elsewhere = { id: makeList(deps, { maker: anna }), household_id: null }
    const other_id = makeHousehold(deps, { runs: [anna] })
    const next_door = { id: makeList(deps, { maker: anna, household_id: other_id }), household_id: other_id }
    const gone = { ...groceries, id: makeList(deps, { maker: anna, household_id: groceries.household_id }) }
    put('rice', 'ris')
    put('porridge', 'Grötris')
    put('tea', 'Te')
    put('personal', 'Ris', {}, elsewhere)
    put('next-door', 'Ris', {}, next_door)
    put('on-deleted', 'Ris', {}, gone)
    db.update(list).set({ deleted_at: deps.now().toISOString() }).where(eq(list.id, gone.id)).run()
    const before = lastSeq(db)
    add('thing', 'Grötris', ['Ris'])

    expect(
      ['rice', 'porridge', 'tea', 'personal', 'next-door', 'on-deleted'].map((id) => one(id).thing_id),
    ).toEqual(['thing', 'thing', null, null, null, 'thing'])
    expect(one('rice').seq).toBeGreaterThan(before)
    expect(one('tea').seq).toBeLessThanOrEqual(before)
    expect(one('on-deleted').seq).toBeLessThanOrEqual(before)
    expect(
      db
        .select()
        .from(change)
        .all()
        .filter(({ seq, kind }) => seq > before && kind === 'item')
        .map(({ object_id, list_id, did }) => ({ object_id, list_id, did }))
        .toSorted((a, b) => (a.object_id < b.object_id ? -1 : 1)),
    ).toEqual([
      { object_id: 'porridge', list_id: groceries.id, did: null },
      { object_id: 'rice', list_id: groceries.id, did: null },
    ])
  })

  it('get one that is given their name, and a new one when the old is removed', () => {
    const { put, add, act, one } = setup()
    add('thing', 'Grötris')
    put('rice', 'Ris')
    expect(one('rice').thing_id).toBeNull()
    act('thing', { did: 'details', details: { other_names: ['Ris'] } })
    expect(one('rice').thing_id).toBe('thing')
    act('thing', { did: 'removed' })
    add('new', 'Ris')
    expect(one('rice').thing_id).toBe('new')
  })

  it('get another with their name when theirs is removed', () => {
    const { put, add, act, one, seqs } = setup()
    put('rice', 'Ris')
    add('first', 'Ris')
    add('second', 'Grötris')
    act('second', { did: 'details', details: { other_names: ['Ris'] } })
    act('second', { did: 'counted', place_id: null, level: 'some', amount: 1, unit: 'kg' })
    const [before = 0] = seqs('rice')
    act('first', { did: 'removed' })

    expect(one('rice')).toMatchObject({ thing_id: 'second' })
    expect(one('rice').seq).toBeGreaterThan(before)
  })

  it('get one also while they are off the list, so that they have it when they come back', () => {
    const { deps, db, call, groceries, put, add, act, one, seqs } = setup()
    put('rice', 'Ris', { kind: 'need', amount: 500, unit: 'g' })
    writeItem(db, call, groceries, { item_id: 'rice', deed: { did: 'removed' } })
    put('tea', 'Te', { kind: 'need', amount: 1, unit: 'pkt' })
    db.update(list).set({ deleted_at: deps.now().toISOString() }).where(eq(list.id, groceries.id)).run()
    const before = seqs('rice', 'tea')
    add('rice-thing', 'Ris')
    add('tea-thing', 'Te')
    act('rice-thing', { did: 'counted', place_id: null, level: 'some', amount: 1, unit: 'kg' })
    act('tea-thing', { did: 'counted', place_id: null, level: 'plenty', amount: null, unit: null })
    expect(seqs('rice', 'tea')).toEqual(before)
    db.update(list).set({ deleted_at: null }).where(eq(list.id, groceries.id)).run()
    writeItem(db, call, groceries, { item_id: 'rice', deed: { did: 'kept' } })

    expect(one('rice')).toMatchObject({ thing_id: 'rice-thing', removed: null, to_buy: [] })
    expect(one('tea')).toMatchObject({ thing_id: 'tea-thing', to_buy: [] })
  })

  it('keep the thing they have when another gets their name', () => {
    const { put, add, act, one } = setup()
    put('rice', 'Ris')
    add('thing', 'Ris')
    act('thing', { did: 'details', details: { name: 'Grötris' } })
    add('other', 'Ris')

    expect(one('rice').thing_id).toBe('thing')
  })
})

describe('what is left to buy', () => {
  const some = { did: 'counted', place_id: null, level: 'some' } as const

  it('gives the item a new number only when an amount on it changes', () => {
    const { db, put, add, act, one, seqs } = setup()
    put('needed', 'Mjöl', { kind: 'need', amount: 500, unit: 'g' })
    put('wanted', 'Socker', { amount: 500, unit: 'g' })
    add('flour', 'Mjöl')
    add('sugar', 'Socker')
    const before = seqs('needed', 'wanted')
    act('sugar', { ...some, amount: 1, unit: 'kg' })
    act('flour', { did: 'details', details: { note: 'Siktat' } })
    expect(seqs('needed', 'wanted')).toEqual(before)

    act('flour', { ...some, amount: 200, unit: 'g' })
    expect(one('needed')).toMatchObject({ seq: lastSeq(db), to_buy: [{ amount: 300, unit: 'g' }] })
    act('flour', { ...some, amount: 1, unit: 'kg' })
    expect(one('needed')).toMatchObject({ seq: lastSeq(db), to_buy: [], enough: true })
  })

  it('gives a new number when the density changes how it adds up, also with plenty at home', () => {
    const { db, put, add, act, one } = setup()
    put('flour-item', 'Mjöl', { kind: 'need', amount: 500, unit: 'g' })
    put('flour-item', 'Mjöl', { kind: 'need', amount: 5, unit: 'dl' })
    add('flour', 'Mjöl')
    act('flour', { did: 'counted', place_id: null, level: 'plenty', amount: null, unit: null })
    const { seq, total } = one('flour-item')
    expect(total).toHaveLength(2)
    act('flour', { did: 'details', details: { grams_per_dl: 60 } })

    expect(one('flour-item').total).toHaveLength(1)
    expect(one('flour-item').seq).toBeGreaterThan(seq)
    expect(one('flour-item').seq).toBe(lastSeq(db))
  })

  it('gives a new number when a need without an amount is there', () => {
    const { db, put, add, act, one } = setup()
    put('flour-item', 'Mjöl', { kind: 'need', amount: null, unit: null })
    add('flour', 'Mjöl')
    expect(one('flour-item').enough).toBe(false)
    act('flour', { ...some, amount: 1, unit: 'kg' })

    expect(one('flour-item')).toMatchObject({ enough: true, seq: lastSeq(db) })
  })

  it('leaves items alone that are off the list', () => {
    const { db, call, groceries, put, add, act, seqs } = setup()
    put('flour-item', 'Mjöl', { kind: 'need', amount: 500, unit: 'g' })
    add('flour', 'Mjöl')
    writeItem(db, call, groceries, { item_id: 'flour-item', deed: { did: 'removed' } })
    const before = seqs('flour-item')
    act('flour', { ...some, amount: 200, unit: 'g' })

    expect(seqs('flour-item')).toEqual(before)
  })
})

describe('settling what other apps need', () => {
  it('shares what is at home and what is over between the needs, and settles nothing twice', () => {
    const { db, call, add, act, one, put } = setup()
    put('flour-item', 'Mjöl', { id: 'bread', kind: 'need', amount: 300, unit: 'g' })
    put('flour-item', 'Mjöl', { id: 'cake', kind: 'need', amount: 500, unit: 'g' })
    add('flour', 'Mjöl')
    act('flour', { did: 'counted', place_id: null, level: 'some', amount: 400, unit: 'g' })
    settleNeeds(db, call, one('flour-item'))
    settleNeeds(db, call, one('flour-item'))

    expect(db.select().from(needBought).all()).toMatchObject([{ need_key: 'cake', amount: 400, unit: 'g' }])
    expect(db.select().from(needBought).all()).toHaveLength(1)
    expect(one('flour-item').to_buy).toEqual([])
  })

  it('uses the density, and not what a removed thing had', () => {
    const { db, call, add, act, one, put } = setup()
    put('flour-item', 'Mjöl', { id: 'bread', kind: 'need', amount: 500, unit: 'g' })
    add('flour', 'Mjöl')
    act('flour', { did: 'details', details: { grams_per_dl: 60 } })
    act('flour', { did: 'counted', place_id: null, level: 'some', amount: 5, unit: 'dl' })
    settleNeeds(db, call, one('flour-item'))
    expect(db.select().from(needBought).all()).toMatchObject([{ amount: 200, item_id: 'flour-item' }])

    db.delete(needBought).run()
    act('flour', { did: 'removed' })
    settleNeeds(db, call, one('flour-item'))
    expect(db.select().from(needBought).all()).toMatchObject([{ amount: 500 }])
  })
})
