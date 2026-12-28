import { describe, expect, it } from 'vitest'

import nameCases from '../../../merge-cases/names.json' with { type: 'json' }
import { NameCasesSchema } from './merge/testing.ts'
import { nameIn, nameKey, namesBeside } from './names.ts'

it('knows a name again however it was typed', () => {
  expect(nameKey('  Gul   Lök ')).toBe('gul lök')
  expect(nameKey('Äpplen'.normalize('NFD'))).toBe(nameKey('äpplen'))
  expect(nameKey('Lök')).not.toBe(nameKey('Lok'))
})

describe('the cases for what a thing is called in a language', () => {
  it.each(NameCasesSchema.parse(nameCases))('$about', ({ lang, name, lang_names, written, shown }) => {
    expect(nameIn(lang, { name, lang_names }, written)).toBe(shown)
  })
})

it('has every other name once, also those in other languages', () => {
  const lang_names = [
    { lang: 'en', name: 'Milk' },
    { lang: 'sv', name: 'Mellanmjölk' },
  ]

  expect(namesBeside({ other_names: ['milk', 'Lättmjölk'], lang_names })).toHaveLength(3)
  expect(namesBeside({ other_names: ['Lättmjölk'] })).toEqual(['Lättmjölk'])
})
