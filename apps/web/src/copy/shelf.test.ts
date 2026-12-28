import { afterEach, beforeEach, expect, it, vi } from 'vitest'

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
