import { describe, expect, it } from 'vitest'

import { JUST_NOW } from '../moved.ts'
import { createTurns } from './turns.ts'

const showing = (value: boolean) => {
  const clock = { at: 10_000 }
  const turns = createTurns(() => clock.at)
  turns.shows(value)

  return {
    ...turns,
    wait: (ms: number) => {
      clock.at += ms
    },
  }
}

describe('a tap on a tick', () => {
  it('does nothing just after somebody else has changed it', () => {
    const { shows, mayTurn, wait } = showing(false)
    shows(true)
    wait(JUST_NOW - 1)
    expect(mayTurn()).toBe(false)
    wait(1)
    expect(mayTurn()).toBe(true)
  })

  it('takes back what the same person just did', () => {
    const { shows, mayTurn, wait } = showing(false)
    expect(mayTurn()).toBe(true)
    shows(true)
    wait(100)
    expect(mayTurn()).toBe(true)
    shows(false)
    wait(100)
    shows(true)
    expect(mayTurn()).toBe(false)
  })

  it('does nothing when it changed under the finger, however long that stayed', () => {
    const { shows, press, release, mayTurn, wait } = showing(false)
    press()
    shows(true)
    wait(2 * JUST_NOW)
    release()
    expect(mayTurn()).toBe(false)
    wait(JUST_NOW)
    press()
    release()
    expect(mayTurn()).toBe(true)
  })
})
