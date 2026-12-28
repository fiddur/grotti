import { expect, it } from 'vitest'

import { nameKey } from './names.ts'

it('knows a name again however it was typed', () => {
  expect(nameKey('  Gul   Lök ')).toBe('gul lök')
  expect(nameKey('Äpplen'.normalize('NFD'))).toBe(nameKey('äpplen'))
  expect(nameKey('Lök')).not.toBe(nameKey('Lok'))
})
