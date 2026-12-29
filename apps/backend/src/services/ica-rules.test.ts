import type { Item, Quantity } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import { isForIca, NOTHING_AGREED, oursOf, rowWith, theirsOf, withAdded } from './ica-rules.ts'

const by = { id: 'elin', name: 'Elin Ek', kind: 'person' as const, account_id: 'elin', through: null }

const itemWith = (more: Partial<Item>): Item => ({
  id: 'milk',
  list_id: 'list',
  seq: 7,
  name: 'Mjölk',
  thing_id: null,
  section_id: null,
  added_by: by,
  added_at: '2026-12-28T08:00:00.000Z',
  parts: [],
  total: [],
  bought: [],
  to_buy: [],
  enough: false,
  ticks: [],
  comments: [],
  kept: null,
  removed: null,
  also_ids: [],
  touches: [],
  removals: [],
  written: {},
  ...more,
})

const sentFor = (...to_buy: Quantity[]) => oursOf(itemWith({ to_buy })).quantity

const row = (name: string, amount: number | null = null, unit: string | null = null) => ({
  id: 'row',
  name,
  amount,
  unit,
  is_ticked: false,
})

describe('what ICA gets', () => {
  it('writes units in Swedish, and pieces as "st"', () => {
    expect(sentFor({ amount: 500, unit: 'g' })).toEqual({ amount: 500, unit: 'g' })
    expect(sentFor({ amount: 2, unit: 'pkt' })).toEqual({ amount: 2, unit: 'pkt' })
    expect(sentFor({ amount: 3, unit: null })).toEqual({ amount: 3, unit: 'st' })
  })

  it('puts amounts that cannot be added up in the one field there is', () => {
    expect(sentFor({ amount: 500, unit: 'g' }, { amount: 1.5, unit: 'pkt' })).toEqual({
      amount: 500,
      unit: 'g + 1,5 pkt',
    })
  })

  it('leaves the amount out rather than cut it off when it is too long', () => {
    const many = ['burkar', 'nävar', 'knippen', 'klickar', 'skivor', 'flingor'].map((unit) => ({
      amount: 2,
      unit,
    }))

    expect(sentFor(...many)).toBeNull()
  })

  it('has no amount when there is none', () => {
    expect(sentFor()).toBeNull()
  })

  it('leaves out what there is enough of at home, and what is removed', () => {
    const removal = {
      seq: 8,
      seen: 7,
      by,
      at: '2026-12-28T09:00:00.000Z',
      did: 'removed' as const,
      place_id: null,
    }

    expect(isForIca(itemWith({}))).toBe(true)
    expect(isForIca(itemWith({ enough: true }))).toBe(false)
    expect(isForIca(itemWith({ removed: removal }))).toBe(false)
  })
})

describe('what ICA has', () => {
  it('knows the units that Grotti knows, and keeps the others as they are written', () => {
    expect(theirsOf(row('Ägg', 2, 'paket'))?.quantity).toEqual({ amount: 2, unit: 'pkt' })
    expect(theirsOf(row('Ägg', 2, 'kartonger'))?.quantity).toEqual({ amount: 2, unit: 'kartonger' })
  })

  it.each([0, -1, Number.NaN, 2_000_000])('has no amount when it says %d', (amount) => {
    expect(theirsOf(row('Ägg', amount, 'st'))?.quantity).toBeNull()
  })

  it('reads an amount in the name only when there is none of its own', () => {
    expect(theirsOf(row('2 l mjölk'))).toMatchObject({ name: 'mjölk', quantity: { amount: 2, unit: 'l' } })
    expect(theirsOf(row('2 l mjölk', 3, 'st'))).toMatchObject({ name: '2 l mjölk', quantity: { amount: 3 } })
  })

  it('keeps what is written when nothing but an amount is', () => {
    expect(theirsOf(row('2 l'))).toMatchObject({ name: '2 l', quantity: null })
  })

  it('reads a name that Grotti has as that name, also when it starts with a number', () => {
    expect(theirsOf(row('7 up'))).toMatchObject({ name: 'up', quantity: { amount: 7 } })
    expect(theirsOf(row('7 up'), new Set(['7 up']))).toMatchObject({ name: '7 up', quantity: null })
  })

  it('passes over a row without a name, and shortens a very long one', () => {
    expect(theirsOf(row('  '))).toBeUndefined()
    expect(theirsOf(row('a'.repeat(300)))?.name).toHaveLength(200)
  })
})

describe('a row that is added to a thing that has a row already', () => {
  const face = { name: 'Mjölk', quantity: null, is_ticked: false }
  const old = { id: 'old', ...face }
  const added = { id: 'new', ...face, quantity: { amount: 2, unit: 'l' } }
  const pair = { item_id: 'milk', row_id: 'old', seen: 7, ours: face, theirs: face, tries: 0 }
  const agreed = { ...NOTHING_AGREED, pairs: [pair] }

  it('leaves when the other one is there', () => {
    expect(withAdded(agreed, added, { item_id: 'milk', theirs: [old, added] })).toEqual({
      ...agreed,
      leaving: ['new'],
    })
  })

  it('takes its place when the other one is gone, and what is agreed is what it says', () => {
    const { quantity } = added
    const ticked = { ...agreed, pairs: [{ ...pair, ours: { ...face, is_ticked: true }, theirs: null }] }
    const other = { ...added, name: 'mjölk' }

    for (const before of [agreed, ticked]) {
      expect(withAdded(before, other, { item_id: 'milk', theirs: [other] })).toMatchObject({
        leaving: [],
        pairs: [
          {
            item_id: 'milk',
            row_id: 'new',
            ours: { ...face, quantity },
            theirs: { ...face, name: 'mjölk', quantity },
          },
        ],
      })
    }
  })
})

describe('changing a row', () => {
  it('takes the name and the amount that are given', () => {
    const to = { name: 'mjölk', quantity: { amount: 3, unit: 'l' } }

    expect(rowWith(row('2 l mjölk'), to)).toEqual(row('mjölk', 3, 'l'))
  })

  it('leaves the name and the amount as they are when only the tick changes', () => {
    expect(rowWith(row('2 l mjölk'), { is_ticked: true })).toEqual({ ...row('2 l mjölk'), is_ticked: true })
  })
})
