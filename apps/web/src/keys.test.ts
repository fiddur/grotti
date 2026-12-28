import { expect, it } from 'vitest'

import { inOrder } from './keys.ts'

const row = (id: string, ...also_ids: string[]) => ({ id, also_ids })

it('keeps the order that was seen, with what is new last', () => {
  expect(inOrder(['milk', 'bread'], [row('eggs'), row('bread'), row('milk')]).map(({ id }) => id)).toEqual([
    'milk',
    'bread',
    'eggs',
  ])
})

it('keeps the place of what was merged, once', () => {
  expect(inOrder(['milk', 'bread', 'eggs'], [row('eggs'), row('bread', 'milk')]).map(({ id }) => id)).toEqual(
    ['bread', 'eggs'],
  )
})
