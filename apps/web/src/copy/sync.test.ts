import { expect, it } from 'vitest'

import type { Making, Waiting } from './waiting.ts'

import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { emptyCopy, opened } from './copy.ts'
import { memoryShelf } from './shelf.ts'
import { asWrittenNow } from './waiting.ts'

const add = (list_id: string, ...names: string[]): Making => ({
  operation: 'add_items',
  input: { list_id, items: names.map((name) => ({ name })) },
})

const namesOn = (browser: ReturnType<typeof openBrowser>, list_id: string) =>
  browser
    .shown(list_id)
    ?.items.map(({ name }) => name)
    .toSorted()

it('reads every list once, and after that only what has changed', async () => {
  const house = openTimedHouse()
  const { ask, elin, maja, household_id, list_id } = house
  await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
  const browser = openBrowser(house, maja)
  expect((await browser.catchUp()).contact).toBe('good')
  expect(namesOn(browser, list_id)).toEqual(['Mjölk'])
  expect(browser.store.now().known?.me?.name).toBe('Maja Ek')

  browser.state.asked = []
  await ask(elin, 'add_items', { list_id, items: [{ name: 'Smör' }] })
  const made = await ask(elin, 'create_list', { name: 'Byggvaror', household_id })
  await browser.catchUp()

  expect(namesOn(browser, list_id)).toEqual(['Mjölk', 'Smör'])
  expect(browser.shown(made.list.id)?.list.name).toBe('Byggvaror')
  expect(browser.state.asked.filter((url) => /\/api\/lists\//.test(url))).toEqual([
    `GET /api/lists/${made.list.id}`,
  ])
})

it('does a change once when the answer was lost', async () => {
  const house = openTimedHouse()
  const { elin, list_id } = house
  const browser = openBrowser(house, elin)
  await browser.catchUp()
  browser.state.loses_answers = true
  await browser.make({
    operation: 'add_items',
    input: { list_id, items: [{ name: 'Mjölk', amount: 1, unit: 'l' }] },
  })
  expect((await browser.catchUp()).contact).toBe('no_connection')
  browser.state.loses_answers = false
  await browser.catchUp()

  expect(browser.item('Mjölk')?.total).toEqual([{ amount: 1, unit: 'l' }])
  expect(browser.store.now().waiting).toEqual([])
})

it('does not bring back what somebody removed, when an old answer comes again', async () => {
  const house = openTimedHouse()
  const { ask, elin, maja, list_id } = house
  const browser = openBrowser(house, elin)
  await browser.catchUp()
  await browser.make(add(list_id, 'Mjölk'))
  const [waiting] = browser.store.now().waiting
  await browser.catchUp()
  const item_id = browser.item('Mjölk')?.id ?? ''
  await ask(maja, 'remove_item', { list_id, item_id })
  await browser.catchUp()
  await browser.store.change((copy) => ({ ...copy, waiting: waiting === undefined ? [] : [waiting] }))
  await browser.catchUp()

  expect(browser.store.now().waiting).toEqual([])
  expect(browser.item('Mjölk')).toBeUndefined()
})

it('puts aside what the server says no to, and sends the rest', async () => {
  const house = openTimedHouse()
  const { ask, elin, nils, list_id } = house
  const alone = await ask(elin, 'create_list', { name: 'Presenter', household_id: null })
  const browser = openBrowser(house, nils)
  await browser.catchUp()
  await browser.make(add(alone.list.id, 'Bok'), add(list_id, 'Tändvätska'))
  await browser.catchUp()

  expect(browser.store.now().waiting).toMatchObject([{ operation: 'add_items', refused: 'not_found' }])
  expect(namesOn(browser, list_id)).toEqual(['Tändvätska'])
})

it('sends nothing as somebody else who signs in', async () => {
  const house = openTimedHouse()
  const { elin, maja, list_id } = house
  const browser = openBrowser(house, elin)
  await browser.catchUp()
  browser.state.is_online = false
  await browser.make(add(list_id, 'Hemlig present'))
  await browser.catchUp()
  browser.state.is_online = true
  browser.state.who = maja
  await browser.catchUp()

  expect(browser.store.now()).toMatchObject({ person: { name: 'Maja Ek' }, waiting: [] })
  expect(namesOn(browser, list_id)).toEqual([])
})

it('keeps what waits when the sign-in has run out, for the same person', async () => {
  const house = openTimedHouse()
  const { elin, list_id } = house
  const browser = openBrowser(house, elin)
  await browser.catchUp()
  browser.state.who = null
  await browser.make(add(list_id, 'Mjölk'))
  expect((await browser.catchUp()).contact).toBe('signed_out')
  expect((await browser.catchUp()).contact).toBe('signed_out')
  expect(browser.store.now()).toMatchObject({ known: { me: null }, waiting: [{ operation: 'add_items' }] })
  browser.state.who = elin
  await browser.catchUp()

  expect(browser.store.now().waiting).toEqual([])
  expect(namesOn(browser, list_id)).toEqual(['Mjölk'])
})

it('leaves nothing behind when somebody signs out', async () => {
  const house = openTimedHouse()
  const browser = openBrowser(house, house.elin)
  await browser.catchUp()
  await browser.sync.clear()

  expect(browser.store.now()).toEqual(emptyCopy)
})

it('leaves no lists behind when the sign-in has run out and nothing waits', async () => {
  const house = openTimedHouse()
  const browser = openBrowser(house, house.elin)
  await browser.catchUp()
  browser.state.who = null
  await browser.catchUp()
  await browser.catchUp()

  expect(browser.store.now()).toMatchObject({ person: null, lists: [], households: [], notices: [] })
})

it('forgets a list that it no longer sees', async () => {
  const house = openTimedHouse()
  const { ask, elin, nils, list_id } = house
  const browser = openBrowser(house, nils)
  await browser.catchUp()
  expect(browser.shown(list_id)).toBeDefined()
  await ask(elin, 'remove_guest', { list_id, account_id: nils.id })
  await browser.catchUp()

  expect(browser.store.now().lists).toEqual([])
})

it('starts over when the server knows less than before, and keeps what waits', async () => {
  const house = openTimedHouse()
  const { ask, elin, list_id } = house
  await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
  const browser = openBrowser(house, elin)
  await browser.catchUp()
  await browser.store.change((copy) => ({ ...copy, seen: 5000, lists: [] }))
  await browser.make(add(list_id, 'Smör'))
  await browser.catchUp()

  expect(namesOn(browser, list_id)).toEqual(['Mjölk', 'Smör'])
  expect(browser.store.now().seen).toBeLessThan(5000)
})

it('reads everything again after a new version of the app, and shows the old meanwhile', async () => {
  const house = openTimedHouse()
  const { elin, list_id } = house
  const first = openBrowser(house, elin)
  await first.catchUp()
  const shelf = memoryShelf(opened({ ...first.store.now() }, '0.1.0'))
  const next = openBrowser(house, elin, { shelf, build: 'two' })
  next.state.is_online = false
  await next.catchUp()
  expect(next.shown(list_id)).toBeDefined()
  next.state.is_online = true
  await next.catchUp()

  expect(next.state.asked).toContain(`GET /api/lists/${list_id}`)
  expect(next.store.now().read_by).toBe('two')
})

const waiting: Waiting = {
  id: 'a',
  made_at: '2026-12-27T14:30:00.000Z',
  seen: 3,
  version: '0.1.0',
  refused: null,
  operation: 'tick_item',
  input: { list_id: 'list', item_id: 'item' },
}

it('keeps only what waits from a copy that was saved in another form', async () => {
  const house = openTimedHouse()
  const browser = openBrowser(house, house.elin)
  await browser.catchUp()
  const { person, seen } = browser.store.now()
  await browser.store.change((copy) => ({ ...copy, waiting: [waiting] }))

  expect(opened({ ...browser.store.now(), shape: 0 }, '0.1.0')).toEqual({
    ...emptyCopy,
    person,
    seen,
    waiting: [waiting],
  })
})

it('changes what an older version left waiting, step by step', () => {
  const rename = (item_id: string) => (): Making => ({
    operation: 'tick_item',
    input: { list_id: 'list', item_id },
  })
  const steps = [
    { version: '0.10.0', operation: 'tick_item', change: rename('last') },
    { version: '0.2.0', operation: 'tick_item', change: rename('first') },
    { version: '0.1.0', operation: 'tick_item', change: rename('never') },
    { version: '0.2.0', operation: 'untick_item', change: rename('other') },
  ] as const

  expect(asWrittenNow(waiting, '0.10.0', steps)).toMatchObject({
    version: '0.10.0',
    input: { item_id: 'last' },
    id: 'a',
  })
  expect(asWrittenNow(waiting, '0.2.0', steps.slice(1))).toMatchObject({ input: { item_id: 'first' } })
  expect(asWrittenNow(waiting, '0.1.0', steps.slice(2))).toMatchObject({ input: { item_id: 'item' } })
})
