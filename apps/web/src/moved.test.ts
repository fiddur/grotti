import { describe, expect, it } from 'vitest'

import type { Look, Spot } from './moved.ts'

import { createMoves, JUST_NOW } from './moved.ts'

type Lying = Partial<Pick<Spot, 'lies' | 'has_room'>>

const at = (tops: Record<string, number>, lying: Lying = {}) =>
  new Map(
    Object.entries(tops).map(([key, top]) => [
      key,
      { top, left: 0, width: 300, height: 60, lies: 'in_page' as const, has_room: false, ...lying },
    ]),
  )

const looking = () => {
  const clock = { at: 10_000 }
  const moves = createMoves(() => clock.at)

  return {
    look: (
      path: string,
      spots: Look['spots'],
      scrolled_before: number,
      scrolled: number,
      more: Partial<Look> = {},
    ) =>
      moves.look({
        path,
        spots,
        scrolled_before,
        scrolled,
        scrolled_itself: 0,
        cover: undefined,
        is_by_person: false,
        ...more,
      }),
    wait: (ms: number) => {
      clock.at += ms
    },
    isJustMoved: (key: string) => moves.isJustMoved(key, clock.at),
    isJustUncovered: (top: number) => moves.isJustUncovered(100, top, clock.at),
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
    look('/lists/1', at({ notice: 700 }, { lies: 'on_top' }), 0, 0)
    look('/lists/1', at({ notice: 700 }, { lies: 'on_top' }), 300, 300)
    expect(isJustMoved('notice')).toBe(false)
  })

  it('is also what is pushed as far as somebody scrolled the other way', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ milk: 400 }), 65, 65)
    look('/lists/1', at({ milk: 400 }), 0, 0)
    expect(isJustMoved('milk')).toBe(true)
  })

  it('is also what the page itself scrolled away, to keep a row below in place', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ onion: 48, milk: 178, cream: 243 }), 140, 140)
    look('/lists/1', at({ onion: 113, cream: 243 }), 140, 75, { scrolled_itself: -65 })
    expect(['onion', 'cream'].map(isJustMoved)).toEqual([true, false])
  })

  it('is not a row that stays when the item beside it opens, but one that is pushed then', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ milk: 100, bread: 160 }), 0, 0)
    look('/lists/1/bread', at({ milk: 100, bread: 263, comment: 300 }), 0, 0)
    expect(['milk', 'bread', 'comment'].map(isJustMoved)).toEqual([false, true, false])
  })

  it('is not what somebody moves by typing, or by scrolling a part of the page', () => {
    const { look, isJustMoved } = looking()
    look('/lists/1', at({ flour: 100, milk: 160 }), 0, 0)
    look('/lists/1', at({ milk: 100, cream: 160 }), 0, 0, { is_by_person: true })
    expect(['milk', 'cream'].map(isJustMoved)).toEqual([false, false])
  })

  it('is a new offer only where something else was', () => {
    const { look, isJustMoved } = looking()
    const offers = { has_room: true }
    look('/lists/1', new Map([...at({ written: 100 }, offers), ...at({ milk: 200 })]), 0, 0)
    look('/lists/1', at({ written: 100, cream: 220, flour: 300 }, offers), 0, 0)
    expect(['written', 'cream', 'flour'].map(isJustMoved)).toEqual([false, true, false])
  })

  it('leaves a place on top where a tap was meant for it', () => {
    const { look, wait, isJustUncovered } = looking()
    const cover = { top: 500, left: 0, width: 300, height: 160 }
    look('/lists/1', at({ milk: 520 }), 0, 0, { cover })
    look('/lists/1', at({ milk: 520 }), 0, 0, { cover: { ...cover, top: 600, height: 60 } })
    expect([isJustUncovered(520), isJustUncovered(400)]).toEqual([true, false])
    wait(JUST_NOW)
    expect(isJustUncovered(520)).toBe(false)
    look('/lists/1', at({ milk: 520 }), 0, 0)
    expect([isJustUncovered(520), isJustUncovered(620)]).toEqual([false, true])
    look('/', at({}), 0, 0)
    expect(isJustUncovered(620)).toBe(false)
  })
})
