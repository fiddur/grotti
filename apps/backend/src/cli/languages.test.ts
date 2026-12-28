import { expect, it } from 'vitest'

import { langsThere, languagesFile, readLanguage } from './languages.ts'

it('finds the languages, with the ones that the apps know in the order they have', () => {
  expect(langsThere().slice(0, 2)).toEqual(['sv', 'en'])
})

it('reads a language that is not there as an empty one', () => {
  expect(readLanguage('tlh')).toEqual({})
  expect(readLanguage('sv')['language']?.['language_name']).toBe('Svenska')
})

it('writes what the server and the web app import, also for a language with a region', () => {
  const { content } = languagesFile(['sv', 'pt-BR'])

  expect(content).toContain("import pt_BR from '../../../../languages/pt-BR.json' with { type: 'json' }\n")
  expect(content).toContain("export const langs = ['sv', 'pt-BR'] as const\n")
  expect(content).toContain("  'pt-BR': pt_BR,\n")
})
