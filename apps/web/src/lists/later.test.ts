import type { Item, Tick } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import { itemNamed, list, olle } from '../testing/items.ts'
import { countedWhile, isForNextTime, isPutOff, lastPutOff } from './later.ts'

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 28, 14, minute)).toISOString()

const by = (minute: number): Tick => ({ seq: minute, at: at(minute), by: olle })

const milk: Item = { ...itemNamed('milk'), next_time: [by(20), by(32), by(25)] }

describe('what is left for next time', () => {
  it('is put off for whoever began to shop before somebody last put it off', () => {
    expect(lastPutOff(milk)?.at).toBe(at(32))
    expect(isPutOff(milk, at(31))).toBe(true)
    expect(isPutOff(milk, at(32))).toBe(false)
    expect(isPutOff(milk, at(40))).toBe(false)
  })

  it('is marked until somebody starts to shop again', () => {
    expect(isForNextTime(milk, list)).toBe(true)
    expect(isForNextTime(milk, { ...list, shopped_at: at(10) })).toBe(true)
    expect(isForNextTime(milk, { ...list, shopped_at: at(40) })).toBe(false)
  })

  it('is over when it is ticked, also from an older server that does not know of it', () => {
    const ticked = { ...milk, ticks: [by(35)] }
    expect(isPutOff(ticked, at(0))).toBe(false)
    expect(isForNextTime(ticked, list)).toBe(false)
    const { next_time: _, ...unknown } = milk
    expect(lastPutOff(unknown)).toBeUndefined()
    expect(isPutOff(unknown, at(0))).toBe(false)
  })

  it('is not counted by whoever shops', () => {
    const items = [
      milk,
      itemNamed('bread'),
      { ...itemNamed('eggs'), enough: true },
      { ...itemNamed('tea'), ticks: [by(33)] },
    ]
    expect(countedWhile({ items }, at(30))).toEqual({ left: 1, ticked: 1 })
    expect(countedWhile({ items }, at(40))).toEqual({ left: 2, ticked: 1 })
  })
})
