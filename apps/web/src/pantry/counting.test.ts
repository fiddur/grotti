import type { Quantity, Stock } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import type { Counted } from './counting.ts'

import { createCounting, isUnreadable, levelShown } from './counting.ts'

const some = (...amounts: Quantity[]): Pick<Stock, 'level' | 'amounts'> => ({ level: 'some', amounts })

const kilos = (amount: number): Quantity => ({ amount, unit: 'kg' })

const open = () => {
  const sent: Counted[] = []
  const waiting: (() => void)[] = []
  const counting = createCounting((counted) => {
    sent.push(counted)

    return new Promise((resolve) => waiting.push(resolve))
  })
  const save = async () => {
    for (const done of waiting.splice(0)) done()
    await new Promise((resolve) => setTimeout(resolve))
  }

  return { ...counting, sent, save }
}

describe('counting', () => {
  it('counts what is there again when it is still some', () => {
    const { choose, sent } = open()

    expect(choose('some', some(kilos(9)))).toBe(true)
    expect(sent).toEqual([{ level: 'some', amount: 9, unit: 'kg' }])
  })

  it('does not send the old amount over one that was just written, whatever is shown meanwhile', () => {
    const { write, choose, sent } = open()
    write(kilos(4))

    expect(choose('some', some(kilos(9)))).toBe(false)
    expect(choose('some', some(kilos(7)))).toBe(false)
    expect(sent).toEqual([{ level: 'some', amount: 4, unit: 'kg' }])
  })

  it('goes by what is shown again when the amount is saved', async () => {
    const { write, choose, save, sent } = open()
    write(kilos(4))
    await save()

    expect(choose('some', some(kilos(5)))).toBe(true)
    expect(sent.at(-1)).toEqual({ level: 'some', amount: 5, unit: 'kg' })
  })

  it('waits for the last amount when an earlier one is saved', async () => {
    const { write, choose, save, sent } = open()
    write(kilos(4))
    const saved = save()
    write(kilos(6))
    await saved

    expect(choose('some', some(kilos(4)))).toBe(false)
    expect(sent.at(-1)).toEqual({ level: 'some', amount: 6, unit: 'kg' })
  })

  it('sends some without an amount after nothing or plenty was just chosen', () => {
    const { write, choose, sent } = open()
    write(kilos(0))

    expect(choose('some', some(kilos(9)))).toBe(true)
    expect(sent.at(-1)).toEqual({ level: 'some' })

    expect(choose('plenty', some(kilos(9)))).toBe(true)
    expect(choose('some', some(kilos(9)))).toBe(true)
    expect(sent.slice(-2)).toEqual([{ level: 'plenty' }, { level: 'some' }])
  })

  it('leaves several amounts that cannot be counted as one', () => {
    const { choose, sent } = open()

    expect(choose('some', some(kilos(1), { amount: 2, unit: 'påsar' }))).toBe(false)
    expect(sent).toEqual([])
  })
})

describe('the level that is shown', () => {
  it('is what the amount that is written will make it', () => {
    expect(levelShown('out', { text: '2 dl', over: 'out' })).toBe('some')
    expect(levelShown('plenty', { text: '2 dl', over: 'plenty' })).toBe('some')
    expect(levelShown('not_counted', { text: '2 dl', over: 'not_counted' })).toBe('some')
    expect(levelShown('some', { text: '0', over: 'some' })).toBe('out')
  })

  it('stays as it is until something that can be read is written', () => {
    expect(levelShown('out', undefined)).toBe('out')
    expect(levelShown('out', { text: 'half a', over: 'out' })).toBe('out')
  })

  it('knows an amount that cannot be read, which stays in the field', () => {
    expect(isUnreadable({ text: 'half a', over: 'out' })).toBe(true)
    expect(isUnreadable({ text: '', over: 'out' })).toBe(false)
    expect(isUnreadable(undefined)).toBe(false)
  })

  it('is what somebody has said since then', () => {
    expect(levelShown('plenty', { text: '0', over: 'some' })).toBe('plenty')
  })
})
