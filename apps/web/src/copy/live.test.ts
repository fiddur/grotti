import { expect, it } from 'vitest'

import type { Events } from './live.ts'
import type { Noted } from './made.ts'
import type { Shelf } from './shelf.ts'
import type { Contact, Outcome, Sent } from './sync.ts'

import { emptyCopy } from './copy.ts'
import { createLive } from './live.ts'
import { memoryShelf } from './shelf.ts'
import { createStore } from './store.ts'

const nothing: Sent = { count: 0, kept: [], lists_gone: [] }

const startLive = (left: Noted[] = [], shelf: Shelf = memoryShelf(emptyCopy)) => {
  const state = {
    left,
    queues: [] as string[][],
    contact: 'good' as Contact,
    sent: nothing,
    runs: 0,
    is_seen: true,
    timers: new Set<{ act: () => void; wait: number }>(),
    noted: [] as Noted[],
    forgotten: [] as string[],
    lines: [] as { open: string | null; events: Events; is_up: boolean }[],
  }
  const store = createStore(shelf, emptyCopy)
  const live = createLive({
    store,
    sync: {
      catchUp: async (): Promise<Outcome> => {
        state.runs += 1
        state.queues.push(store.now().waiting.map(({ id }) => id))
        await Promise.resolve()

        return { contact: state.contact, sent: state.sent }
      },
      clear: () => store.change(() => emptyCopy),
      doubt: () => {},
    },
    listen: (open, events) => {
      const line = { open, events, is_up: true }
      state.lines.push(line)

      return () => {
        line.is_up = false
      }
    },
    later: (act, wait) => {
      const timer = { act, wait }
      state.timers.add(timer)

      return () => state.timers.delete(timer)
    },
    stamp: () => ({ id: 'a'.repeat(16), at: Date.parse('2026-12-27T14:30:00.000Z'), version: '0.1.0' }),
    isSeen: () => state.is_seen,
    onHello: () => {},
    notes: {
      write: (all) => {
        state.noted.push(...all)
        state.left = [...state.left, ...all]
      },
      read: () => state.left,
      forget: (ids) => {
        state.forgotten.push(...ids)
        state.left = state.left.filter(({ waiting }) => !ids.includes(waiting.id))
      },
    },
  })
  const waits = () => [...state.timers].map(({ wait }) => wait)
  const up = () => state.lines.filter(({ is_up }) => is_up)

  return { live, state, store, waits, up }
}

it('sends what waits and stops listening before signing out, and goes on when that fails', async () => {
  const { live, state, up } = startLive()
  await live.catchUp()
  const seen: [number, number][] = []

  const listening = up()[0]
  const leaving = live.leave(async () => seen.push([state.runs, up().length]))
  listening?.events.onHello()
  await leaving
  expect(seen).toEqual([[3, 0]])
  expect(state.runs).toBe(3)
  expect(up()).toHaveLength(0)

  await expect(live.leave(async () => Promise.reject(new Error('no answer')))).rejects.toThrow('no answer')
  await live.catchUp()
  expect(up()).toHaveLength(1)
})

const tick = { operation: 'tick_item' as const, input: { list_id: 'list', item_id: 'item' } }

const NOW = Date.parse('2026-12-27T14:30:00.000Z')

const left = (id: string, person_id = 'elin', ago = 0): Noted => ({
  person_id,
  nth: 0,
  waiting: {
    ...tick,
    id,
    made_at: new Date(NOW - ago).toISOString(),
    seen: 3,
    version: '0.1.0',
    refused: null,
  },
})

const elins = { ...emptyCopy, person: { id: 'elin', name: 'Elin Ek' } }

const keptShelf = (): Shelf => ({ ...memoryShelf(emptyCopy), keeps: () => true })

it('notes what is made at once, for a page that is closed before it is saved, and forgets it then', async () => {
  const { live, state, store } = startLive([], keptShelf())
  await live.make(tick)
  expect(state.noted).toEqual([])

  await store.change(() => elins)
  const making = live.make(tick)
  expect(state.noted).toMatchObject([{ person_id: 'elin', waiting: { ...tick, id: 'a'.repeat(16) } }])
  expect(store.now().waiting).toEqual([])
  expect(state.left).toHaveLength(1)
  await making
  expect(store.now().waiting).toEqual(state.noted.map(({ waiting }) => waiting))
  expect(state.left).toEqual([])
})

it('keeps a note until it is sent when nothing can be saved in the browser', async () => {
  const { live, state, store } = startLive([left('from another page')])
  await live.takeNoted()
  expect(state.left).toHaveLength(1)

  await store.change(() => elins)
  await live.catchUp()
  await live.make(tick)
  expect(store.now().waiting.map(({ id }) => id)).toEqual(['from another page', 'a'.repeat(16)])
  expect(state.left).toHaveLength(2)

  await store.change((copy) => ({ ...copy, waiting: copy.waiting.slice(1) }))
  await live.catchUp()
  expect(state.left.map(({ waiting }) => waiting.id)).toEqual(['a'.repeat(16)])
  expect(store.now().waiting).toHaveLength(1)
})

it('takes what a page that was closed left behind when it looks again, and forgets what is not theirs', async () => {
  const { live, state, store } = startLive([], keptShelf())
  await store.change(() => elins)
  state.left = [left('from another page'), left("Olle's", 'olle')]
  state.contact = 'no_connection'
  live.lookAgain()
  await live.catchUp()
  expect(state.queues[0]).toEqual(['from another page'])
  expect(state.left.map(({ person_id }) => person_id)).toEqual(['olle'])

  state.contact = 'good'
  await live.catchUp()
  expect(store.now().waiting.map(({ id }) => id)).toEqual(['from another page'])
  expect(state.left).toEqual([])
})

it('forgets what was noted when someone signs out', async () => {
  const { live, state } = startLive([left('from another page')])
  await live.clear()

  expect(state.left).toEqual([])
})

it('adds nothing for somebody else when it is saved only after another person has signed in', async () => {
  const kept = keptShelf()
  const { live, state, store } = startLive([], kept)
  await store.change(() => elins)
  await kept.change((copy) => ({ ...copy, person: { id: 'olle', name: 'Olle Ek' } }))
  await live.make(tick)

  expect(store.now().waiting).toEqual([])
  expect(state.left.map(({ person_id }) => person_id)).toEqual(['elin'])
})

it('keeps what is made just after a person was signed out for them, and not for the next one', async () => {
  const { live, state, store } = startLive([], keptShelf())
  await store.change(() => elins)
  await store.change(() => emptyCopy)
  await live.make(tick)
  expect(store.now().waiting).toEqual([])
  expect(state.left.map(({ person_id }) => person_id)).toEqual(['elin'])

  await store.change(() => ({ ...emptyCopy, person: { id: 'olle', name: 'Olle Ek' } }))
  await live.catchUp()
  expect(store.now().waiting).toEqual([])
  expect(state.left).toEqual([])
})

it('numbers what is noted in the order it was made', async () => {
  const { live, state, store } = startLive([], keptShelf())
  await store.change(() => elins)
  await Promise.all([live.make(tick), live.make(tick)])

  expect(state.noted.map(({ nth }) => nth)).toEqual([1, 2])
})

it('does not send a refused change again when the person has read about it', async () => {
  const { live, state, store } = startLive()
  await store.change(() => elins)
  await live.make(tick)
  expect(state.left).toHaveLength(1)
  await live.forgetRefused(['a'.repeat(16)])

  expect(state.left).toEqual([])
})

it('tells what a closed page left behind when it was sent, but not right after the page was loaded again', async () => {
  for (const [ago, told] of [
    [2000, undefined],
    [5 * 60 * 1000, { was_away: true }],
  ] as const) {
    const { live, state, store } = startLive([], keptShelf())
    await store.change(() => elins)
    state.left = [left('from another page', 'elin', ago)]
    await live.takeNoted()
    state.sent = { ...nothing, count: 1 }
    await live.catchUp()

    if (told === undefined) expect(live.now().sent).toBeUndefined()
    else expect(live.now().sent).toMatchObject(told)
  }
})

it('leaves a change where it is when another page has already put it in the queue', async () => {
  const { live, store } = startLive([], keptShelf())
  const [first, second] = [left('a'.repeat(16)).waiting, left('second').waiting]
  await store.change(() => ({ ...elins, waiting: [first, second] }))
  await live.make(tick)

  expect(store.now().waiting).toEqual([first, second])
})

it('listens when it has reached the server, with the list that is open', async () => {
  const { live, up } = startLive()
  await live.catchUp()
  live.watch('list')

  expect(up().map(({ open }) => open)).toEqual(['list'])
})

it('asks only when something is new', async () => {
  const { live, state, store, up } = startLive()
  await live.catchUp()
  await store.change((copy) => ({ ...copy, seen: 7 }))
  up()[0]?.events.onRing(7)
  expect(state.runs).toBe(1)
  up()[0]?.events.onRing(8)
  expect(state.runs).toBe(2)
})

it('runs once more, and only once, for everything that comes while it is running', async () => {
  const { live, state } = startLive()
  await Promise.all([live.catchUp(), live.catchUp(), live.catchUp(), live.catchUp()])

  expect(state.runs).toBe(2)
})

it('says that there is no connection first when it fails twice, and tries again more and more seldom', async () => {
  const { live, state, waits, up } = startLive()
  await live.catchUp()
  state.contact = 'no_connection'
  await live.catchUp()
  expect(live.now().contact).toBe('good')
  expect(up()).toEqual([])
  expect(waits()).toEqual([1000])
  await live.catchUp()
  expect(live.now().contact).toBe('no_connection')
  expect(waits()).toEqual([2000])
  for (const _ of Array.from({ length: 10 })) await live.catchUp()
  expect(waits()).toEqual([60_000])
  state.contact = 'good'
  await live.catchUp()
  expect(live.now().contact).toBe('good')
  expect(waits()).toEqual([])
  expect(up()).toHaveLength(1)
})

it('tells what was sent only after it had to wait', async () => {
  const { live, state } = startLive()
  await live.catchUp()
  state.sent = { ...nothing, count: 1 }
  await live.catchUp()
  expect(live.now().sent).toBeUndefined()
  live.loseConnection()
  state.sent = { ...nothing, count: 3 }
  await live.catchUp()
  expect(live.now().sent).toMatchObject({ count: 3, was_away: true })
  live.forgetSent()
  expect(live.now().sent).toBeUndefined()
})

it('says that it was away after two failures, or when something waited from before', async () => {
  const { live, state } = startLive()
  await live.catchUp()
  state.contact = 'no_connection'
  await live.catchUp()
  state.contact = 'good'
  state.sent = { ...nothing, count: 1, lists_gone: ['Byggvaror'] }
  await live.catchUp()
  expect(live.now().sent?.was_away).toBe(true)

  const next = startLive()
  next.state.sent = { ...nothing, count: 1 }
  await next.live.catchUp()
  expect(next.live.now().sent).toBeUndefined()
})

it('tells what was kept without saying that it was away, when it was not', async () => {
  const { live, state } = startLive()
  await live.catchUp()
  state.sent = { ...nothing, count: 1, lists_gone: ['Byggvaror'] }
  await live.catchUp()

  expect(live.now().sent).toMatchObject({ lists_gone: ['Byggvaror'], was_away: false })
})

it('hangs up when nobody looks at it, and catches up when somebody does', async () => {
  const { live, state, up } = startLive()
  await live.catchUp()
  up()[0]?.events.onHere({
    lists: [{ list_id: 'list', here: [{ id: 'olle', name: 'Olle' }], ticking: null }],
  })
  expect(live.now().here).toHaveLength(1)
  state.is_seen = false
  live.lookAgain()
  expect(up()).toEqual([])
  expect(live.now().here).toEqual([])
  state.is_seen = true
  live.lookAgain()
  await live.catchUp()
  expect(up()).toHaveLength(1)
})

it('waits before it listens again when the line is cut', async () => {
  const { live, state, waits, up } = startLive()
  await live.catchUp()
  up()[0]?.events.onLost()
  expect(up()).toEqual([])
  expect(state.runs).toBe(1)
  expect(waits()).toEqual([1000])
})
