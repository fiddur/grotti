import { describe, expect, it } from 'vitest'

import type { Browser, TimedHouse } from '../testing/browsers.ts'
import type { Making } from './waiting.ts'

import { label } from '../../../backend/src/db/schema.ts'
import { makeApp } from '../../../backend/src/testing/people.ts'
import { bringingBack, removing } from '../lists/selecting.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { newId } from './new-id.ts'
import { pickSection } from './shown.ts'

const START = Date.parse('2026-12-27T14:30:00.000Z')

const minute = (at: number) => new Date(START + at * 60_000).toISOString()

const add = (list_id: string, name: string, amount?: number, unit?: string): Making => ({
  operation: 'add_items',
  input: { list_id, items: [{ id: newId(), name, amount, unit }] },
})

const startTwo = async (prepare: (house: TimedHouse) => void = () => {}) => {
  const house = openTimedHouse()
  prepare(house)
  const elin = openBrowser(house, house.elin)
  const maja = openBrowser(house, house.maja)
  await elin.make(add(house.list_id, 'Mjölk', 7, 'dl'))
  await elin.catchUp()
  await maja.catchUp()
  const item_id = elin.item('Mjölk')?.id ?? ''

  return { house, elin, maja, on: { list_id: house.list_id, item_id } }
}

type Two = Awaited<ReturnType<typeof startTwo>>

const both = ({ elin, maja }: Two, name: string) => [elin, maja].map((one) => one.item(name))

const whileElinIsAway = async (
  two: Two,
  { elins, majas }: { elins: (house: TimedHouse) => Making[]; majas: (house: TimedHouse) => Making[] },
) => {
  const { house, elin, maja } = two
  elin.state.is_online = false
  house.pass(1)
  await elin.make(...elins(house))
  expect((await elin.catchUp()).contact).toBe('no_connection')
  house.pass(1)
  await maja.make(...majas(house))
  await maja.catchUp()
  elin.state.is_online = true
  house.pass(1)
  const outcome = await elin.catchUp()
  await maja.catchUp()

  return outcome
}

const expectNothingWaits = (...all: Browser[]) => {
  for (const { store } of all) expect(store.now().waiting).toEqual([])
}

describe('what happens without a connection', () => {
  it('ticks off once when both ticked the same, with the name and time of the first', async () => {
    const two = await startTwo()
    const tick: Making = { operation: 'tick_item', input: two.on }
    await whileElinIsAway(two, { elins: () => [tick], majas: () => [tick] })

    for (const item of both(two, 'Mjölk')) {
      expect(item?.ticks[0]).toMatchObject({ by: { name: 'Elin Ek' }, at: minute(1) })
    }
    expectNothingWaits(two.elin, two.maja)
  })

  it('keeps both when one ticked and the other changed the amount', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [{ operation: 'tick_item', input: two.on }],
      majas: () => [{ operation: 'set_item_amount', input: { ...two.on, amount: 2, unit: 'l' } }],
    })

    for (const item of both(two, 'Mjölk')) {
      expect(item).toMatchObject({ total: [{ amount: 2, unit: 'l' }], ticks: [{ by: { name: 'Elin Ek' } }] })
    }
  })

  it('takes the amount that was written last, not the one that was sent last', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [{ operation: 'set_item_amount', input: { ...two.on, amount: 1, unit: 'l' } }],
      majas: () => [{ operation: 'set_item_amount', input: { ...two.on, amount: 3, unit: 'l' } }],
    })

    for (const item of both(two, 'Mjölk')) expect(item?.total).toEqual([{ amount: 3, unit: 'l' }])
  })

  it('adds up what both added, and keeps both reasons', async () => {
    const two = await startTwo()
    const { list_id } = two.on
    await whileElinIsAway(two, {
      elins: () => [add(list_id, 'Vispgrädde', 2, 'dl')],
      majas: () => [add(list_id, 'vispgrädde', 3, 'dl')],
    })

    const [here, there] = [two.elin, two.maja].map((one) =>
      one.shown(list_id)?.items.filter(({ name }) => name.toLowerCase() === 'vispgrädde'),
    )
    expect(here).toEqual(there)
    expect(here).toHaveLength(1)
    expect(here?.[0]?.total).toEqual([{ amount: 5, unit: 'dl' }])
    expect(here?.[0]?.parts.map(({ by }) => by.name).toSorted()).toEqual(['Elin Ek', 'Maja Ek'])
  })

  it.each([
    ['changed', { operation: 'set_item_amount', input: { amount: 2, unit: 'l' } }],
    ['commented', { operation: 'add_comment', input: { text: 'Laktosfri' } }],
  ] as const)('keeps and marks what one removed and the other %s, and tells both', async (_, theirs) => {
    const two = await startTwo()
    const { sent } = await whileElinIsAway(two, {
      elins: () => [{ operation: 'remove_item', input: two.on }],
      majas: () => [
        theirs.operation === 'add_comment'
          ? { operation: 'add_comment', input: { item_id: two.on.item_id, ...theirs.input } }
          : { operation: 'set_item_amount', input: { ...two.on, ...theirs.input } },
      ],
    })

    for (const item of both(two, 'Mjölk')) {
      expect(item?.kept?.removal.by.name).toBe('Elin Ek')
      expect(item?.kept?.because.map(({ by }) => by.name)).toEqual(['Maja Ek'])
    }
    expect(sent).toMatchObject({ count: 1, kept: [{ name: 'Mjölk', who: 'Maja Ek' }] })
    for (const { store } of [two.elin, two.maja]) {
      expect(store.now().notices.map(({ kind, name }) => ({ kind, name }))).toEqual([
        { kind: 'item_kept', name: 'Mjölk' },
      ])
    }
  })

  it('keeps what an app needed more of while the one who connected it cleared it', async () => {
    const two = await startTwo()
    const { house, elin, on } = two
    const app = makeApp(house.deps, house.elin, {
      rights: ['lists:write'],
      lists: 'every',
      name: 'Sage Burner',
    })
    const send = (amount: number) => {
      const needs = [{ key: 'milk', name: 'Mjölk', amount, unit: 'l' }]

      return house.ask(app, 'replace_needs', { list_id: on.list_id, needs })
    }
    await send(5)
    await elin.catchUp()
    elin.state.is_online = false
    house.pass(1)
    await send(7)
    await elin.make(
      { operation: 'tick_item', input: on },
      { operation: 'clear_ticked', input: { list_id: on.list_id, item_ids: [on.item_id] } },
    )
    expect(elin.item('Mjölk')).toBeUndefined()
    elin.state.is_online = true
    const { sent } = await elin.catchUp()

    expect(sent.kept).toMatchObject([{ name: 'Mjölk', who: 'Sage Burner' }])
    expect(elin.item('Mjölk')?.kept).toMatchObject({
      removal: { did: 'cleared' },
      because: [{ did: 'needs' }],
    })
  })

  it('lets anyone settle the mark, and the notices go away', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [{ operation: 'remove_item', input: two.on }],
      majas: () => [{ operation: 'set_item_amount', input: { ...two.on, amount: 2, unit: 'l' } }],
    })
    await two.maja.make({ operation: 'resolve_kept', input: { item_id: two.on.item_id, keep: true } })
    expect(two.maja.item('Mjölk')?.kept).toBeNull()
    await two.maja.catchUp()
    await two.elin.catchUp()

    for (const item of both(two, 'Mjölk')) expect(item?.kept).toBeNull()
    for (const { store } of [two.elin, two.maja]) expect(store.now().notices).toEqual([])
  })

  it('brings back what one removed when the other ticked it off without a connection', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [{ operation: 'tick_item', input: two.on }],
      majas: () => [{ operation: 'remove_item', input: two.on }],
    })

    for (const item of both(two, 'Mjölk')) {
      expect(item).toMatchObject({
        ticks: [{ by: { name: 'Elin Ek' } }],
        kept: { removal: { by: { name: 'Maja Ek' } } },
      })
    }
  })

  it('removes at once what nobody has changed since', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [{ operation: 'remove_item', input: two.on }],
      majas: () => [add(two.on.list_id, 'Smör')],
    })

    expect(both(two, 'Mjölk')).toEqual([undefined, undefined])
    expect(both(two, 'Smör').map((item) => item?.name)).toEqual(['Smör', 'Smör'])
  })

  it('leaves a deleted list among the deleted ones, and tells who deleted it that somebody changed it', async () => {
    const two = await startTwo()
    const { house, elin, maja } = two
    const { list_id } = house
    maja.state.is_online = false
    await maja.make(add(list_id, 'Smör'))
    await house.ask(house.elin, 'delete_list', { list_id })
    maja.state.is_online = true
    const { sent } = await maja.catchUp()
    await elin.catchUp()

    expect(sent.lists_gone).toHaveLength(1)
    expect(maja.shown(list_id)).toBeUndefined()
    expect(elin.shown(list_id)).toBeUndefined()
    expect(elin.store.now().notices).toMatchObject([
      { kind: 'deleted_list_changed', by: { name: 'Maja Ek' } },
    ])
    expectNothingWaits(elin, maja)
  })
})

describe('what is shown before it is sent', () => {
  it('goes by the clock when that is far behind, as the server does with what it is told', async () => {
    const { elin, on } = await startTwo()
    elin.state.late = 60_000
    await elin.make({ operation: 'set_item_amount', input: { ...on, amount: 1, unit: 'l' } })

    expect(elin.store.now().waiting[0]?.made_at).toBe(minute(-1))
  })

  it('is the last amount, also when the clock is a little slow', async () => {
    const { elin, maja, on } = await startTwo()
    await maja.make({ operation: 'set_item_amount', input: { ...on, amount: 3, unit: 'l' } })
    await maja.catchUp()
    await elin.catchUp()
    elin.state.late = 4000
    await elin.make({ operation: 'set_item_amount', input: { ...on, amount: 1, unit: 'l' } })

    expect(elin.item('Mjölk')?.total).toEqual([{ amount: 1, unit: 'l' }])
    await elin.catchUp()
    expect(elin.item('Mjölk')?.total).toEqual([{ amount: 1, unit: 'l' }])
  })

  it('has everything that was done, and says what is not sent', async () => {
    const { house, elin, on } = await startTwo()
    elin.state.is_online = false
    const id = newId()
    await elin.make(
      { operation: 'add_items', input: { list_id: house.list_id, items: [{ id, name: 'Glögg' }] } },
      {
        operation: 'set_item_amount',
        input: { list_id: house.list_id, item_id: id, amount: 1, unit: 'flaska' },
      },
      { operation: 'add_comment', input: { item_id: id, text: 'Den röda' } },
      { operation: 'tick_item', input: on },
    )

    const shown = elin.shown(house.list_id)
    expect(shown?.list).toMatchObject({ left: 1, ticked: 1 })
    expect(elin.item('Glögg')).toMatchObject({
      id,
      total: [{ amount: 1, unit: 'flaska' }],
      comments: [{ text: 'Den röda', by: { name: 'Elin Ek' } }],
    })
    expect([...(shown?.unsent ?? [])].toSorted()).toEqual([id, on.item_id].toSorted())
  })

  it('is the same after it has been sent', async () => {
    const { house, elin, on } = await startTwo()
    elin.state.is_online = false
    house.pass(1)
    const comment_id = newId()
    await elin.make(
      add(house.list_id, 'mjölk', 1, 'l'),
      { operation: 'update_item', input: { ...on, name: 'Havremjölk' } },
      { operation: 'add_comment', input: { id: comment_id, item_id: on.item_id, text: 'Hoppsan' } },
      { operation: 'delete_comment', input: { comment_id } },
      add(house.list_id, 'Smör'),
      { operation: 'tick_item', input: on },
      { operation: 'untick_item', input: on },
      { operation: 'tick_item', input: on },
    )
    const plain = () =>
      elin.shown(house.list_id)?.items.map(({ name, total, to_buy, ticks, comments, parts }) => ({
        name,
        total,
        to_buy,
        ticked: ticks.map(({ by, at }) => [by.name, at]),
        comments,
        parts: parts.map(({ kind, amount, unit }) => ({ kind, amount, unit })),
      }))
    const before = plain()
    elin.state.is_online = true
    await elin.catchUp()

    expect(plain()).toEqual(before)
    expect(before?.map(({ name }) => name)).toEqual(['Havremjölk', 'Smör'])
  })

  it('takes off only what was ticked when it was cleared', async () => {
    const { house, elin, on } = await startTwo()
    await elin.make({ operation: 'tick_item', input: on }, add(house.list_id, 'Smör'))
    await elin.make({ operation: 'clear_ticked', input: { list_id: house.list_id, item_ids: [on.item_id] } })
    const id = elin.item('Smör')?.id ?? ''
    await elin.make({ operation: 'tick_item', input: { list_id: house.list_id, item_id: id } })

    expect(elin.shown(house.list_id)?.items.map(({ name }) => name)).toEqual(['Smör'])
    await elin.catchUp()
    expect(elin.shown(house.list_id)?.items.map(({ name }) => name)).toEqual(['Smör'])
  })
})

describe('labels', () => {
  const namesOn = (browser: Browser, name: string) => {
    const { label_ids = [], list_id = '' } = browser.item(name) ?? {}

    return browser
      .shown(list_id)
      ?.labels.filter(({ id }) => label_ids.includes(id))
      .map(({ name: shown_as }) => shown_as)
  }

  it('of two people both stay, also when one of them has no connection', async () => {
    const labels = ['Needed now', 'If found'].map((name, position) => ({
      id: newId(),
      name,
      emoji: null,
      position,
    }))
    const [now = '', found = ''] = labels.map(({ id }) => id)
    const two = await startTwo(({ deps, household_id }) => {
      deps.db
        .insert(label)
        .values(labels.map((one) => ({ ...one, household_id })))
        .run()
    })
    const { elin, maja, on } = two

    await whileElinIsAway(two, {
      elins: () => [{ operation: 'update_item', input: { ...on, add_labels: [now] } }],
      majas: () => [{ operation: 'update_item', input: { ...on, add_labels: [found] } }],
    })
    for (const browser of [elin, maja]) expect(namesOn(browser, 'Mjölk')).toEqual(['Needed now', 'If found'])
  })
})

describe('a removal that is regretted', () => {
  it.each([true, false])('brings everything back, when it was sent: %s', async (is_sent) => {
    const { elin, maja, house, on } = await startTwo()
    await elin.make(add(on.list_id, 'Smör', 2), {
      operation: 'add_comment',
      input: { id: newId(), item_id: on.item_id, text: 'Den röda' },
    })
    await elin.catchUp()
    const before = elin.shown(on.list_id)?.items ?? []
    elin.state.is_online = is_sent
    house.pass(1)
    await elin.make(...removing(before))
    await elin.catchUp()
    expect(elin.shown(on.list_id)?.items).toEqual([])

    house.pass(1)
    await elin.make(...bringingBack(before))
    elin.state.is_online = true
    await elin.catchUp()
    await maja.catchUp()
    for (const browser of [elin, maja]) {
      expect(browser.shown(on.list_id)?.items).toMatchObject(
        before.map(({ id, total, comments }) => ({ id, total, comments, kept: null, removed: null })),
      )
    }
    expectNothingWaits(elin, maja)
  })
})

describe('a new section', () => {
  const inNew = (two: Two, section_name: string): Making => ({
    operation: 'update_item',
    input: { ...two.on, section_name },
  })
  const sectionOf = (browser: Browser, name: string) => {
    const { section_id } = browser.item(name) ?? {}

    return browser.shown(browser.item(name)?.list_id ?? '')?.sections.find(({ id }) => id === section_id)
      ?.name
  }

  it('is there at once without a connection, also for other things, and is made once', async () => {
    const two = await startTwo()
    const { elin, maja, house } = two
    const { list_id } = two.on
    await elin.make(add(list_id, 'Oolong'))
    await elin.catchUp()
    const before = elin.shown(list_id)?.sections ?? []
    elin.state.is_online = false
    await elin.make(inNew(two, 'Te & kaffe'))

    const offline = elin.shown(list_id)?.sections ?? []
    expect(offline.map(({ name }) => name)).toEqual([...before.map(({ name }) => name), 'Te & kaffe'])
    expect(sectionOf(elin, 'Mjölk')).toBe('Te & kaffe')

    const picked = pickSection(offline, offline.at(-1) ?? { id: '', name: '' })
    expect(picked).toEqual({ section_name: 'Te & kaffe' })
    const oolong = { list_id, item_id: elin.item('Oolong')?.id ?? '' }
    await elin.make({ operation: 'update_item', input: { ...oolong, ...picked } })
    expect(sectionOf(elin, 'Oolong')).toBe('Te & kaffe')

    elin.state.is_online = true
    house.pass(1)
    await elin.catchUp()
    await maja.catchUp()
    for (const browser of [elin, maja]) {
      expect(browser.shown(list_id)?.sections.map(({ name }) => name)).toEqual(
        offline.map(({ name }) => name),
      )
      expect(['Mjölk', 'Oolong'].map((name) => sectionOf(browser, name))).toEqual([
        'Te & kaffe',
        'Te & kaffe',
      ])
    }
    expectNothingWaits(elin, maja)
  })

  it('is known as soon as the server has answered', async () => {
    const two = await startTwo()
    const { elin } = two
    await elin.make(inNew(two, 'Te & kaffe'))
    elin.state.whenAsked = (question) => {
      if (question.startsWith('GET /api/changes')) elin.state.is_online = false
    }
    await elin.catchUp()

    expectNothingWaits(elin)
    expect(sectionOf(elin, 'Mjölk')).toBe('Te & kaffe')
  })

  it('is the one that is there when it is called the same', async () => {
    const sections = [{ id: 'bread', name: 'Bröd' }]

    expect(pickSection(sections, { id: '+', name: 'bröd' })).toEqual({ section_id: 'bread' })
    expect(pickSection(sections, { id: 'bread', name: 'Bröd' })).toEqual({ section_id: 'bread' })
  })
})

describe('shopping without a connection', () => {
  const leave = ({ on }: Two): Making => ({ operation: 'put_off_item', input: on })
  const isLater = (browser: Browser) => (browser.item('Mjölk')?.next_time ?? []).length > 0
  const sentTo = (browser: Browser) =>
    browser.state.asked.filter((question) => question.startsWith('POST')).map((one) => one.split('/').at(-1))

  it('leaves a thing for next time at once, and for everyone when the connection is back', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [leave(two)],
      majas: () => [{ operation: 'set_item_amount', input: { ...two.on, amount: 2, unit: 'l' } }],
    })

    for (const item of both(two, 'Mjölk')) {
      expect(item).toMatchObject({ next_time: [{ by: { name: 'Elin Ek' }, at: minute(1) }], kept: null })
    }
    expectNothingWaits(two.elin, two.maja)
  })

  it('is taken back, also before it was sent', async () => {
    const two = await startTwo()
    const { elin, on } = two
    elin.state.is_online = false
    await elin.make(leave(two))
    expect(isLater(elin)).toBe(true)
    expect(elin.shown(on.list_id)?.unsent.has(on.item_id)).toBe(true)
    await elin.make({ operation: 'bring_back_item', input: on })
    expect(isLater(elin)).toBe(false)
  })

  it('is over when somebody else puts it in the cart', async () => {
    const two = await startTwo()
    await whileElinIsAway(two, {
      elins: () => [leave(two)],
      majas: () => [{ operation: 'tick_item', input: two.on }],
    })

    for (const item of both(two, 'Mjölk')) expect(item?.ticks).toHaveLength(1)
  })

  it('knows when somebody last began, also from what waits to be sent', async () => {
    const { elin, maja, house, on } = await startTwo()
    const { list_id } = on
    const shoppedAt = (browser: Browser) => browser.shown(list_id)?.list.shopped_at
    expect(shoppedAt(elin)).toBeUndefined()
    await maja.make({ operation: 'start_shopping', input: { list_id } })
    await maja.catchUp()
    await elin.catchUp()
    expect(shoppedAt(elin)).toBe(minute(0))

    elin.state.is_online = false
    house.pass(5)
    await elin.make({ operation: 'start_shopping', input: { list_id } })
    expect(shoppedAt(elin)).toBe(minute(5))
    expect(shoppedAt(maja)).toBe(minute(0))
  })

  it('begins after what was put off before it, and before what is put off then, also by a slow clock', async () => {
    const two = await startTwo()
    const { elin, maja, on } = two
    const lastPutOffAt = () => elin.item('Mjölk')?.next_time?.at(-1)?.at ?? ''
    const shoppedAt = () => elin.shown(on.list_id)?.list.shopped_at ?? ''
    await maja.make(leave(two))
    await maja.catchUp()
    await elin.catchUp()

    elin.state.late = 3000
    await elin.make({ operation: 'start_shopping', input: { list_id: on.list_id } })
    expect(shoppedAt() > lastPutOffAt()).toBe(true)
    await elin.make(leave(two))
    expect(lastPutOffAt() > shoppedAt()).toBe(true)
  })

  it('does not count starting and stopping as changes', async () => {
    const two = await startTwo()
    const { list_id } = two.on
    const outcome = await whileElinIsAway(two, {
      elins: () => [
        { operation: 'start_shopping', input: { list_id } },
        leave(two),
        { operation: 'stop_shopping', input: { list_id } },
      ],
      majas: () => [],
    })

    expect(outcome.sent).toEqual({ count: 1, kept: [], lists_gone: [] })
    expect(sentTo(two.elin).slice(-3)).toEqual(['start-shopping', 'put-off', 'stop-shopping'])
  })

  it('tells that the list was deleted when something was ticked off there', async () => {
    const two = await startTwo()
    const { elin, house, on } = two
    elin.state.is_online = false
    for (const change of [
      { operation: 'start_shopping', input: { list_id: on.list_id } },
      { operation: 'tick_item', input: on },
      { operation: 'stop_shopping', input: { list_id: on.list_id } },
    ] as const) {
      await elin.make(change)
    }
    house.pass(1)
    const name = elin.shown(on.list_id)?.list.name
    await house.ask(house.elin, 'delete_list', { list_id: on.list_id })
    elin.state.is_online = true
    const { sent } = await elin.catchUp()

    expect(sent).toEqual({ count: 1, kept: [], lists_gone: [name] })
    expectNothingWaits(elin)
  })

  it('says nothing when the list is gone for whoever shopped', async () => {
    const two = await startTwo()
    const { elin, house, on } = two
    elin.state.is_online = false
    await elin.make({ operation: 'start_shopping', input: { list_id: 'not there' } })
    house.pass(1)
    elin.state.is_online = true
    const { sent } = await elin.catchUp()

    expect(sent.lists_gone).toEqual([])
    expectNothingWaits(elin)
    expect(elin.shown(on.list_id)).toBeDefined()
  })
})
