import type { Author, Item } from '@grotti/shared'

import { mergeItem, mergeThing, newThing, withTotals } from '@grotti/shared'
import { ItemCasesSchema, ThingCasesSchema } from '@grotti/shared/testing'
import { describe, expect, it } from 'vitest'

import itemCases from '../../../../merge-cases/items.json' with { type: 'json' }
import thingCases from '../../../../merge-cases/things.json' with { type: 'json' }
import { account, author, label, needSet, place, section, thing } from '../db/schema.ts'
import { testDeps } from '../testing/harness.ts'
import { makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { readItems, saveItem } from './items.ts'
import { readThings, saveThing } from './things.ts'

const AT = '2026-12-27T12:00:00.000Z'

const setup = (people: Record<string, Author>) => {
  const deps = testDeps()
  const { db } = deps
  const maker = makePerson(deps, 'Maker')
  const household_id = makeHousehold(deps, { runs: [maker] })
  const list_id = makeList(deps, { maker, household_id })
  const accounts = new Set(Object.values(people).flatMap(({ account_id }) => account_id ?? []))
  for (const id of accounts) {
    db.insert(account).values({ id, name: id, role: 'user', lang: 'sv', created_at: AT }).run()
  }
  for (const [app_key, one] of Object.entries(people)) {
    db.insert(author)
      .values({ ...one, app_key })
      .run()
  }
  for (const id of ['shelf', 'freezer', 'cellar']) {
    db.insert(place).values({ id, household_id, name: id, position: 0 }).run()
  }
  for (const id of ['dairy', 'cold']) {
    db.insert(section).values({ id, household_id, name: id, position: 0 }).run()
  }
  for (const id of ['now', 'found']) {
    db.insert(label).values({ id, household_id, name: id, position: 0 }).run()
  }

  return { db, household_id, list_id }
}

const personOf = (people: Record<string, Author>, name: string): Author => {
  const found = people[name]
  if (found === undefined) throw new Error(`There is no ${name}`)

  return found
}

describe('an item is the same after it has been saved', () => {
  const { people, cases } = ItemCasesSchema.parse(itemCases)

  it.each(cases)('$about', ({ changes }) => {
    const { db, household_id, list_id } = setup(people)
    for (const id of ['thing-1', 'thing-fruit', 'thing-rice', 'thing-spice']) {
      db.insert(thing).values({ id, household_id, seq: 1, name: id, name_key: id, written: {} }).run()
    }
    db.insert(needSet)
      .values({ id: 'needs', list_id, app_key: 'app', app_name: 'Sage Burner', replaced_at: AT })
      .run()

    changes.reduce<Item[]>((items, { by, item_id, deed, ...when }) => {
      const made = { ...when, by: personOf(people, by) }
      const merged = mergeItem(
        items,
        made,
        deed.did === 'added' ? { list_id, deed } : { list_id, item_id: item_id ?? '', deed },
      )
      if (merged === null) return items

      const saved = withTotals(merged, { stock: [], grams_per_dl: null })
      const needs = saved.parts.filter(({ kind }) => kind === 'need')
      saveItem(db, saved, new Map(needs.map(({ id }) => [id, { need_set_id: 'needs', need_key: id }])))
      expect(readItems(db, [saved.id], null)).toEqual([saved])

      return [...items.filter(({ id }) => id !== saved.id), saved]
    }, [])
  })
})

describe('a thing is the same after it has been saved', () => {
  const { people, cases } = ThingCasesSchema.parse(thingCases)

  it.each(cases)('$about', ({ changes }) => {
    const { db, household_id } = setup(people)
    const created = { seq: 1, seen: 0, by: personOf(people, 'anna'), at: AT }

    changes.reduce(
      (one, { by, deed, ...when }) => {
        const merged = mergeThing(one, { ...when, by: personOf(people, by) }, deed)
        saveThing(db, merged)
        expect(readThings(db, ['rice'])).toEqual([merged])

        return merged
      },
      newThing(household_id, created, { id: 'rice', name: 'Grötris' }),
    )
  })
})
