import type { ListSummary } from '@grotti/shared'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { Copy } from './copy.ts'

import { emptyCopy } from './copy.ts'
import { databaseShelf } from './shelf.ts'

const silent = () => ({ addEventListener: () => {} })

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps what is done in memory when the database never answers', async () => {
  const open = vi.fn(silent)
  vi.stubGlobal('indexedDB', { open })
  const shelf = databaseShelf('0.1.0', () => 'id')
  const first = shelf.change((copy) => ({ ...copy, seen: 1 }))
  await vi.advanceTimersByTimeAsync(4000)

  expect(await first).toEqual({ ...emptyCopy, seen: 1 })
  expect(shelf.keeps()).toBe(false)
  expect((await shelf.change((copy) => copy)).seen).toBe(1)
  expect(open).toHaveBeenCalledTimes(1)
})

it('opens no database while the page is being left, and goes on when the page is back', async () => {
  const open = vi.fn(() => {
    throw new Error('Not allowed')
  })
  vi.stubGlobal('indexedDB', { open })
  const shelf = databaseShelf('0.1.0', () => 'id')
  shelf.rest()
  const made = vi.fn()
  const change = shelf.change((copy) => ({ ...copy, seen: 1 })).then(made)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(open).not.toHaveBeenCalled()
  expect(made).not.toHaveBeenCalled()

  shelf.wake()
  await change
  expect(open).toHaveBeenCalled()
  expect(made).toHaveBeenCalledWith({ ...emptyCopy, seen: 1 })
})

it('does the same when the database may not be opened', async () => {
  const open = vi.fn(() => {
    throw new Error('Not allowed')
  })
  vi.stubGlobal('indexedDB', { open })
  const shelf = databaseShelf('0.1.0', () => 'id')

  expect((await shelf.change((copy) => ({ ...copy, seen: 1 }))).seen).toBe(1)
  expect(shelf.keeps()).toBe(false)
  expect(open).toHaveBeenCalledTimes(2)
})

type Hear = () => void

const fakeDatabases = () => {
  const held = new Map<string, unknown>()
  const made: { is_open: boolean; aborted: number }[] = []

  const ears = () => {
    const heard = new Map<string, Hear[]>()

    return {
      addEventListener: (kind: string, hear: Hear) => heard.set(kind, [...(heard.get(kind) ?? []), hear]),
      tell: (kind: string) => heard.get(kind)?.forEach((hear) => hear()),
    }
  }

  const answer = (result: unknown, wait = 0) => {
    const { addEventListener, tell } = ears()
    setTimeout(() => tell('success'), wait)

    return { addEventListener, result }
  }

  const transactionOn = (database: { aborted: number }) => {
    const { addEventListener, tell } = ears()
    const state = { is_over: false }
    const writes: [string, unknown][] = []
    const over = (kind: string) => {
      if (state.is_over) return
      state.is_over = true
      if (kind === 'complete') for (const [key, value] of writes) held.set(key, value)
      tell(kind)
    }
    setTimeout(() => over('complete'), 50)

    return {
      addEventListener,
      abort: () => {
        database.aborted += 1
        over('abort')
      },
      objectStore: () => ({
        get: (key: string) => answer(held.get(key)),
        getAllKeys: () => answer([...held.keys()]),
        getAll: () => answer([...held.values()]),
        put: (value: unknown, key: string) => writes.push([key, value]),
        delete: (key: string) => held.delete(key),
      }),
    }
  }

  const open = () => {
    const database = { is_open: true, aborted: 0 }
    made.push(database)

    return answer(
      {
        transaction: () => transactionOn(database),
        close: () => {
          database.is_open = false
        },
      },
      10,
    )
  }

  return { open, made, held }
}

it('lets go of the database when the page is left, and does it again when the page is back', async () => {
  const { open, made } = fakeDatabases()
  vi.stubGlobal('indexedDB', { open })
  const shelf = databaseShelf('0.1.0', () => 'id')
  const changes = [1, 2].map(() => shelf.change((copy) => ({ ...copy, seen: copy.seen + 1 })))
  await vi.advanceTimersByTimeAsync(15)
  shelf.rest()
  await vi.advanceTimersByTimeAsync(1000)
  expect(made).toEqual([
    { is_open: false, aborted: 1 },
    { is_open: false, aborted: 1 },
  ])

  shelf.wake()
  await vi.advanceTimersByTimeAsync(1000)
  expect((await Promise.all(changes)).every(({ seen }) => seen > 0)).toBe(true)
  expect(made).toHaveLength(4)
  expect(shelf.keeps()).toBe(true)

  shelf.rest()
  expect(made.every(({ is_open }) => !is_open)).toBe(true)
})

it('closes a database that opens only after the page was left', async () => {
  const { open, made } = fakeDatabases()
  vi.stubGlobal('indexedDB', { open })
  const shelf = databaseShelf('0.1.0', () => 'id')
  void shelf.change((copy) => copy)
  await vi.advanceTimersByTimeAsync(5)
  shelf.rest()
  await vi.advanceTimersByTimeAsync(1000)

  expect(made).toEqual([{ is_open: false, aborted: 0 }])
})

const food: ListSummary = {
  id: 'food',
  seq: 1,
  name: 'Veckohandling',
  sort: 'store',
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

it('forgets a pantry and a list that are gone, also after the page has been loaded again', async () => {
  const { open, held } = fakeDatabases()
  vi.stubGlobal('indexedDB', { open })
  const ids = ['a', 'b', 'c', 'd']
  const load = () => databaseShelf('0.1.0', () => ids.shift() ?? 'more')
  const done = async (work: Promise<Copy>) => {
    await vi.advanceTimersByTimeAsync(1000)

    return work
  }
  await done(
    load().change((copy) => ({
      ...copy,
      lists: [{ list: food, sections: [], items: [] }],
      pantries: [{ household_id: 'home', things: [] }],
    })),
  )
  expect([...held.keys()]).toEqual(expect.arrayContaining(['list food', 'pantry home']))

  const gone = await done(load().change((copy) => ({ ...copy, lists: [], pantries: [] })))
  expect(gone).toEqual(emptyCopy)
  expect([...held.keys()]).not.toContain('list food')
  expect([...held.keys()]).not.toContain('pantry home')
  expect(await done(load().change((copy) => copy))).toEqual(emptyCopy)
})
