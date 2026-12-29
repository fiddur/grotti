import { describe, expect, it } from 'vitest'

import { itemNamed, olle } from '../testing/items.ts'
import { beginningAt, createTrips, TRIPS, UNTOUCHED } from './trips.ts'

const NOON = Date.parse('2026-12-28T12:00:00.000Z')
const BEGAN = '2026-12-28T12:00:00.000Z'

const kept = (held = new Map<string, string>()) => ({
  held,
  getItem: (key: string) => held.get(key) ?? null,
  setItem: (key: string, value: string) => void held.set(key, value),
  removeItem: (key: string) => void held.delete(key),
})

const open = (storage = kept()) => {
  const clock = { at: NOON }
  const trips = createTrips(
    () => storage,
    () => clock.at,
  )

  return {
    trips,
    storage,
    wait: (ms: number) => {
      clock.at += ms
    },
  }
}

describe('who shops on this device', () => {
  it('shops on one list until they are done, also after the page was closed', () => {
    const { trips, storage } = open()
    trips.begin('food', 'elin', BEGAN)
    trips.begin('tools', 'elin', BEGAN)
    expect(trips.on('food', 'elin')?.began_at).toBe(BEGAN)
    expect(open(storage).trips.on('food', 'elin')?.began_at).toBe(BEGAN)

    trips.end('food')
    expect(trips.on('food', 'elin')).toBeUndefined()
    expect(trips.on('tools', 'elin')?.began_at).toBe(BEGAN)
  })

  it('is not known here any longer when they have signed out', () => {
    const { trips, storage } = open()
    trips.begin('food', 'elin', BEGAN)
    trips.forget()
    expect(trips.on('food', 'elin')).toBeUndefined()
    expect(storage.held.size).toBe(0)
  })

  it('is one person, not whoever signs in next', () => {
    const { trips } = open()
    trips.begin('food', 'elin', BEGAN)
    expect(trips.on('food', 'olle')).toBeUndefined()
    trips.touch('food', 'olle')
    expect(trips.on('food', 'elin')).toBeDefined()
  })

  it('is over when nothing has been touched for 3 hours', () => {
    const { trips, wait } = open()
    trips.begin('food', 'elin', BEGAN)
    wait(UNTOUCHED - 1)
    trips.touch('food', 'elin')
    wait(UNTOUCHED - 1)
    expect(trips.on('food', 'elin')?.began_at).toBe(BEGAN)
    wait(1)
    expect(trips.on('food', 'elin')).toBeUndefined()
    trips.touch('food', 'elin')
    expect(trips.on('food', 'elin')).toBeUndefined()
  })

  it('works in a browser that keeps nothing, and with something odd in what was kept', () => {
    const refuse = () => {
      throw new Error('Not allowed')
    }
    const { trips } = open({ held: new Map(), getItem: refuse, setItem: refuse, removeItem: refuse })
    trips.begin('food', 'elin', BEGAN)
    expect(trips.on('food', 'elin')?.began_at).toBe(BEGAN)
    trips.forget()
    expect(trips.on('food', 'elin')).toBeUndefined()

    for (const odd of ['{', 'null', '[]', '{"food":{"began_at":1}}']) {
      expect(open(kept(new Map([[TRIPS, odd]]))).trips.on('food', 'elin')).toBeUndefined()
    }
  })

  it('gets the hint until it has been seen', () => {
    const { trips, storage } = open()
    expect(trips.isHinted()).toBe(false)
    trips.hint()
    expect(open(storage).trips.isHinted()).toBe(true)
  })
})

describe('when a shopping begins', () => {
  it('is after everything that was put off before it, also by a clock that is ahead', () => {
    const milk = itemNamed('milk')
    const ahead = { ...milk, next_time: [{ seq: 2, at: '2026-12-28T12:00:03.000Z', by: olle }] }
    expect(beginningAt(NOON, [milk])).toBe(BEGAN)
    expect(beginningAt(NOON, [milk, ahead])).toBe('2026-12-28T12:00:03.001Z')
  })
})
