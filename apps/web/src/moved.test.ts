import { describe, expect, it } from 'vitest'

import { createMoves, JUST_NOW } from './moved.ts'

const at = (tops: Record<string, number>) =>
  new Map(Object.entries(tops).map(([key, top]) => [key, { top, left: 0 }]))

const looking = () => {
  const clock = { at: 10_000 }
  const moves = createMoves(() => clock.at)

  return {
    look: moves.look,
    wait: (ms: number) => {
      clock.at += ms
    },
    isJustMoved: (key: string) => moves.isJustMoved(key, clock.at),
  }
}

describe('what has just moved', () => {
  it('is what stands somewhere else on the screen, for half a second', () => {
    const { look, wait, isJustMoved } = looking()
    look('/lists/1', at({ milk: 100, bread: 160 }), 0, 0)
    expect(isJustMoved('milk')).toBe(false)
    look('/lists/1', at({ milk: 100, bread: 220 }), 0, 0)
    expect([isJustMoved('milk'), isJustMoved('bread')]).toEqual([false, true])
    wait(JUST_NOW)
    expect(isJustMoved('bread')).toBe(false)
  })

  it('is also what comes in on a page that is open, but not a page that opens', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ milk: 100 }), 0, 0)
    expect(isJustMoved('milk')).toBe(false)
    look('/lists/1', at({ milk: 100, bread: 160 }), 0, 0)
    expect(isJustMoved('bread')).toBe(true)
    look('/lists/2', at({ screws: 100 }), 0, 0)
    expect(isJustMoved('screws')).toBe(false)
  })

  it('is not what somebody scrolled past, with or without a change', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ milk: 400 }), 0, 0)
    look('/lists/1', at({ milk: 100 }), 300, 300)
    expect(isJustMoved('milk')).toBe(false)
  })

  it('is not what the page kept in place when something came in above it', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ milk: 100 }), 300, 300)
    look('/lists/1', at({ milk: 100 }), 300, 360)
    expect(isJustMoved('milk')).toBe(false)
    look('/lists/1', at({ milk: 60 }), 400, 460)
    expect(isJustMoved('milk')).toBe(false)
  })

  it('is not what lies on top of a page that is scrolled', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ notice: 700 }), 0, 0)
    look('/lists/1', at({ notice: 700 }), 300, 300)
    expect(isJustMoved('notice')).toBe(false)
  })
})
