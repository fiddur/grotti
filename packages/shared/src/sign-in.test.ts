import { describe, expect, it } from 'vitest'

import { localPath } from './sign-in.ts'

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
