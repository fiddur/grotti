import { describe, expect, it } from 'vitest'

import { localPath, moveTo } from './sign-in.ts'

describe('where to go after signing in', () => {
  it('is a page on this server', () => {
    expect(localPath('/connect?client_id=1&state=a%20b')).toBe('/connect?client_id=1&state=a%20b')
    expect(localPath('/account#ways')).toBe('/account#ways')
  })

  it('is never another server', () => {
    for (const wanted of [
      'https://evil.example/',
      '//evil.example/',
      String.raw`/\evil.example/`,
      '/\t/evil.example/',
      'javascript:alert(1)',
      '',
      null,
      undefined,
    ]) {
      expect(localPath(wanted)).toBe('/')
    }
  })
})

describe('getting in with a code at an address', () => {
  const placeOf = (address: string) => {
    const [, protocol = '', hostname = ''] = /^(https?:)\/\/(\[.*\]|[^:]+)/.exec(address) ?? []

    return { origin: address, protocol, hostname }
  }
  const move = (from: string | null, here: string) =>
    moveTo(placeOf(here), from === null ? null : placeOf(from))
  const home = 'https://grotti.example.org'

  it('moves the server to another address with a name and https', () => {
    expect(move(home, 'https://new.example.org')).toBe('moves')
    expect(move('http://localhost:3000', home)).toBe('moves')
  })

  it('keeps the passkeys when only the port changes', () => {
    expect(move(home, `${home}:8443`)).toBe('moves_with_passkeys')
    expect(move('http://localhost:3000', 'http://localhost:3001')).toBe('moves_with_passkeys')
  })

  it('leaves the server where it is at its own address', () => {
    expect(move(home, home)).toBe('stays')
    expect(move(null, home)).toBe('stays')
  })

  it('leaves the server where it is, and says why, where passkeys do not work or through a tunnel', () => {
    expect(move(home, 'http://new.example.org')).toBe('needs_https')
    expect(move(home, 'http://localhost:3000')).toBe('needs_https')
    expect(move(home, 'http://192.168.1.5:3000')).toBe('passkey_needs_name')
    expect(move(home, 'https://[fd00::1]')).toBe('passkey_needs_name')
  })
})
