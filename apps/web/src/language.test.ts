import { expect, it } from 'vitest'

import { langFor } from './language.ts'

it('goes by the person’s own choice first, then what is chosen here, the server’s and the browser’s', () => {
  const own = { lang: 'en', lang_from: 'person' } as const
  const usual = { lang: 'en', lang_from: 'server' } as const
  const none = { lang: 'en', lang_from: 'device' } as const

  expect(langFor({ me: own, chosen: 'sv', server: 'sv', device: 'sv' })).toBe('en')
  expect(langFor({ me: usual, chosen: 'sv', server: 'en', device: 'en' })).toBe('sv')
  expect(langFor({ me: usual, chosen: undefined, server: 'en', device: 'sv' })).toBe('en')
  expect(langFor({ me: none, chosen: undefined, server: 'auto', device: 'sv' })).toBe('sv')
})

it('speaks as the account says when the answer comes from a server that does not say who chose', () => {
  expect(langFor({ me: { lang: 'en' }, chosen: undefined, server: undefined, device: 'sv' })).toBe('en')
})

it('speaks as the browser when only a newer version knows the language', () => {
  const own = { lang: 'tlh', lang_from: 'person' } as const
  const usual = { lang: 'tlh', lang_from: 'server' } as const

  expect(langFor({ me: own, chosen: undefined, server: 'auto', device: 'en' })).toBe('en')
  expect(langFor({ me: usual, chosen: undefined, server: 'tlh', device: 'en' })).toBe('en')
  expect(langFor({ me: usual, chosen: 'sv', server: 'tlh', device: 'en' })).toBe('sv')
  expect(langFor({ me: null, chosen: undefined, server: 'tlh', device: 'en' })).toBe('en')
})

it('shows someone who has not signed in what they chose, the server’s language or the browser’s', () => {
  expect(langFor({ me: null, chosen: 'en', server: 'sv', device: 'sv' })).toBe('en')
  expect(langFor({ me: null, chosen: undefined, server: 'sv', device: 'en' })).toBe('sv')
  expect(langFor({ me: null, chosen: undefined, server: 'auto', device: 'en' })).toBe('en')
  expect(langFor({ me: null, chosen: undefined, server: undefined, device: 'sv' })).toBe('sv')
})
