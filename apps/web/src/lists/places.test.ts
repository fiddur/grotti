import type { Item, ListSummary, Made } from '@grotti/shared'

import { mergeItem } from '@grotti/shared'
import { describe, expect, it } from 'vitest'

import type { ShownList } from '../copy/shown.ts'
import type { PlacedGroup } from './places.ts'

import { authorOf } from '../copy/shown.ts'
import { hasAnyLeft } from './places.ts'
import { createStill, STILL } from './still.ts'

const olle = authorOf({ id: 'olle', name: 'Olle' })

const made = (seq: number): Made => ({
  seq,
  seen: seq - 1,
  by: olle,
  at: new Date(Date.UTC(2026, 11, 28, 12, seq)).toISOString(),
})

const list: ListSummary = {
  id: 'list',
  seq: 1,
  name: 'Veckohandling',
  sort: 'added',
  household_id: null,
  seen_as: 'maker',
  can_manage: true,
  made_by: null,
  left: 0,
  ticked: 0,
  people: [],
  guests: [],
  fed_by: [],
  here: [],
  ticking: null,
  latest: null,
  ica_name: null,
  deleted_at: null,
}

const known = (item: Item | null): Item => {
  if (item === null) throw new Error('The item was not made')

  return item
}

const added = (name: string): Item =>
  known(
    mergeItem([], made(1), {
      list_id: 'list',
      deed: {
        did: 'added',
        id: name,
        name,
        thing_id: null,
        section_id: null,
        part: { id: `${name}-part`, kind: 'added', amount: null, unit: null, label: null, url: null },
      },
    }),
  )

const ticked = (item: Item): Item => ({ ...item, ticks: [{ seq: 2, at: made(2).at, by: olle }] })

const forNextTime = (item: Item): Item => ({
  ...item,
  next_time: [{ seq: 2, at: made(2).at, by: olle }],
})

const shownWith = (...items: Item[]): ShownList => ({
  list,
  items,
  sections: [],
  labels: [],
  unsent: new Set(),
})

const [milk, bread, eggs] = [added('milk'), added('bread'), added('eggs')]

const written = (groups: readonly PlacedGroup[]): string =>
  groups
    .map(({ kind, rows }) => {
      const names = rows.map(
        ({ item, is_gone }) => `${item.name}${item.ticks.length > 0 ? '*' : ''}${is_gone ? '-' : ''}`,
      )

      return `${kind}: ${names.join(' ')}`
    })
    .join(', ')

const stillAt = () => {
  const clock = { at: 100_000 }
  const still = createStill(() => clock.at)

  return {
    still,
    wait: (ms: number) => {
      clock.at += ms
    },
    show: (...items: Item[]) => written(still.show(shownWith(...items), 'en').groups),
  }
}

describe('rows that stay where they are', () => {
  it('keeps a ticked row in its place until nobody has touched the rows for a while', () => {
    const { still, wait, show } = stillAt()
    show(milk, bread, eggs)
    still.touch()
    expect(show(ticked(milk), bread, eggs)).toBe('all: milk* bread eggs')
    wait(STILL - 1)
    still.touch()
    wait(STILL - 1)
    expect(show(ticked(milk), ticked(bread), eggs)).toBe('all: milk* bread* eggs')
    wait(1)
    still.settle()
    expect(show(ticked(milk), ticked(bread), eggs)).toBe('all: eggs, cart: milk* bread*')
  })

  it('lets a tick that was wrong be taken back where it was made', () => {
    const { still, show } = stillAt()
    show(milk, bread)
    still.touch()
    show(ticked(milk), bread)
    expect(show(milk, bread)).toBe('all: milk bread')
  })

  it('shows what somebody else ticks in its place first, also when nobody has touched anything', () => {
    const { still, wait, show } = stillAt()
    show(milk, bread)
    expect(show(ticked(milk), bread)).toBe('all: milk* bread')
    wait(STILL - 1)
    expect(show(ticked(milk), ticked(bread))).toBe('all: milk* bread*')
    expect(still.left()).toBe(1)
  })

  it('keeps the place of what somebody else removes, and does not call it something to buy', () => {
    const { still, wait, show } = stillAt()
    show(milk, bread)
    expect(show(bread)).toBe('all: milk- bread')
    wait(STILL)
    still.settle()
    expect(show(bread)).toBe('all: bread')
  })

  it('waits with what others add while the rows are used, and shows it at once otherwise', () => {
    const { still, show } = stillAt()
    show(milk)
    still.touch()
    expect(show(milk, bread)).toBe('all: milk')
    still.leave()
    expect(show(milk, bread)).toBe('all: milk bread')
    expect(show(milk, bread, eggs)).toBe('all: milk bread eggs')
  })

  it('shows at once what somebody does elsewhere on the page', () => {
    const { still, show } = stillAt()
    show(milk, bread)
    still.touch()
    still.leave()
    expect(show(bread)).toBe('all: bread')
  })

  it('follows a row that was merged into another one', () => {
    const { still, show } = stillAt()
    show(milk, bread)
    still.touch()
    expect(show({ ...bread, also_ids: ['milk'] })).toBe('all: milk- bread')
  })

  it('puts what was just added first at once, and back when the adding is done', () => {
    const { still, show } = stillAt()
    const landing = (landed: string[], ...items: Item[]) => {
      const { groups, has_landed } = still.show(shownWith(...items), 'en', landed)

      return [written(groups), has_landed]
    }
    show(milk, bread)
    still.touch()
    expect(landing(['eggs'], milk, bread, eggs)).toEqual(['landed: eggs, all: milk bread', true])
    expect(landing(['eggs'], milk, bread, eggs)).toEqual(['landed: eggs, all: milk bread', false])
    still.touch()
    expect(landing(['eggs'], milk, bread, ticked(eggs))).toEqual(['landed: eggs*, all: milk bread', false])
    expect(landing([], milk, bread, eggs)).toEqual(['all: milk bread eggs', false])
  })

  it('knows what is added from what comes back to the things that were just added', () => {
    const { still, show, wait } = stillAt()
    const landing = (landed: string[], ...items: Item[]) => {
      const { groups, has_landed } = still.show(shownWith(...items), 'en', landed)

      return [written(groups), has_landed]
    }
    const again = { ...eggs, also_ids: ['more eggs'] }
    show(milk, bread)
    landing(['eggs'], milk, eggs)
    landing(['milk', 'eggs'], milk, eggs)
    expect(landing(['more eggs', 'milk', 'eggs'], milk, eggs)).toEqual(['landed: milk eggs', false])
    expect(landing(['more eggs', 'milk', 'eggs'], milk, again)).toEqual(['landed: eggs milk', true])
    wait(STILL)
    still.settle()
    expect(landing(['more eggs', 'milk', 'eggs'], milk, ticked(again))).toEqual([
      'landed: milk, cart: eggs*',
      false,
    ])
    still.touch()
    expect(landing(['more eggs', 'milk', 'eggs'], milk, again)).toEqual(['landed: milk, cart: eggs', false])
    wait(STILL)
    still.settle()
    expect(landing(['more eggs', 'milk', 'eggs'], milk, again)).toEqual(['landed: eggs milk', false])
  })

  it('keeps what is put off in its place first, with time to take it back', () => {
    const { still, wait } = stillAt()
    const show = (...items: Item[]) => written(still.show(shownWith(...items), 'en', [], made(1).at).groups)
    show(milk, bread)
    still.touch()
    expect(show(forNextTime(milk), bread)).toBe('all: milk bread')
    expect(show(milk, bread)).toBe('all: milk bread')
    show(forNextTime(milk), bread)
    wait(STILL)
    still.settle()
    expect(show(forNextTime(milk), bread)).toBe('all: bread, later: milk')
    still.touch()
    expect(show(milk, bread)).toBe('all: bread, later: milk')
    wait(STILL)
    still.settle()
    expect(show(milk, bread)).toBe('all: milk bread')
  })

  it('sorts at once when somebody starts to shop, and when they are done', () => {
    const { still } = stillAt()
    const all = shownWith(forNextTime(milk), bread)
    still.show(all, 'en')
    still.touch()
    const shopping = still.show(all, 'en', [], made(1).at)
    expect([written(shopping.groups), shopping.has_turned]).toEqual(['all: bread, later: milk', true])
    still.touch()
    const done = still.show(all, 'en')
    expect([written(done.groups), done.has_turned]).toEqual(['all: milk bread', true])
    expect(still.show(all, 'en').has_turned).toBe(false)
  })

  it('does not say that all is done before the last row has moved', () => {
    const { still } = stillAt()
    still.show(shownWith(milk), 'en')
    still.touch()
    expect(hasAnyLeft(still.show(shownWith(ticked(milk)), 'en').groups)).toBe(true)
    still.settle()
    expect(hasAnyLeft(still.show(shownWith(ticked(milk)), 'en').groups)).toBe(false)
  })
})
