import { describe, expect, it } from 'vitest'

import { areAllPublic, askPublic, isPublicAddress } from './outgoing.ts'

describe('asking other servers', () => {
  it.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '2a00:1450:400f:80c::200e'])('may ask %s', (address) => {
    expect(isPublicAddress(address)).toBe(true)
  })

  it.each([
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    'fd00::1',
    'fe80::1',
    'grotti.example.org',
  ])('may not ask %s', (address) => {
    expect(isPublicAddress(address)).toBe(false)
  })

  it('stops at a name with even one address that is not public', () => {
    const [outside, inside] = [{ address: '8.8.8.8' }, { address: '192.168.1.1' }]

    expect(areAllPublic([outside, outside])).toBe(true)
    expect(areAllPublic([outside, inside])).toBe(false)
    expect(areAllPublic([])).toBe(false)
  })

  it.each(['http://example.org/app', 'https://127.0.0.1/app', 'https://[::1]/app', 'https://localhost/app'])(
    'refuses %s before it connects',
    async (address) => {
      await expect(askPublic(new URL(address), { limit: 10, patience: 1000 })).rejects.toThrow(
        'is not a public address',
      )
    },
  )
})
