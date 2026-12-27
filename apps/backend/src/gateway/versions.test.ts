import { expect, it } from 'vitest'

import { isOlder } from './versions.ts'

it('compares versions by their numbers', () => {
  const pairs: [string, string, boolean][] = [
    ['0.1.0', '0.2.0', true],
    ['0.9.0', '0.10.0', true],
    ['0.10.0', '0.9.0', false],
    ['1.0.0', '0.9.9', false],
    ['0.2.0', '0.2.0', false],
    ['0.2.0', '0.2.1', true],
    ['', '0.1.0', true],
  ]

  for (const [version, than, older] of pairs) {
    expect([version, than, isOlder(version, than)]).toEqual([version, than, older])
  }
})
