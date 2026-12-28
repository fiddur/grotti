import { describe, expect, it } from 'vitest'

import { createAttempts, networkOf } from './attempts.ts'

describe('attempts', () => {
  it('are counted for each address, and forgotten after a while', () => {
    const clock = { now: Date.parse('2026-12-27T12:00:00Z') }
    const attempts = createAttempts(() => new Date(clock.now))
    attempts.add('a', 10)
    clock.now += 9 * 60_000
    attempts.add('a', 10)

    expect([attempts.count('a'), attempts.count('b')]).toEqual([2, 0])
    clock.now += 60_000
    expect(attempts.count('a')).toBe(0)
    expect(attempts.add('a', 10)).toBe(1)
  })

  it('can be taken back one at a time, also when they are forgotten', () => {
    const clock = { now: Date.parse('2026-12-27T12:00:00Z') }
    const attempts = createAttempts(() => new Date(clock.now))
    attempts.add('a', 10)
    attempts.add('a', 10)
    attempts.takeBack('a')
    attempts.takeBack('b')

    expect([attempts.count('a'), attempts.count('b')]).toEqual([1, 0])
    clock.now += 11 * 60_000
    attempts.takeBack('a')
    expect(attempts.add('a', 10)).toBe(1)
  })

  it('do not fill the memory', () => {
    const attempts = createAttempts(() => new Date())
    for (let one = 0; one < 10_001; one += 1) attempts.add(`${one}`, 10)

    expect([attempts.count('0'), attempts.count('1'), attempts.count('10000')]).toEqual([0, 1, 1])
  })

  it('from one IPv6 network count together', () => {
    expect(networkOf('2001:db8:1:2:aaaa::1')).toBe(networkOf('2001:db8:1:2::9'))
    expect(networkOf('2001:db8:1:3::1')).not.toBe(networkOf('2001:db8:1:2::1'))
    expect(networkOf('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7')
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7')
  })
})
