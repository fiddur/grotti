import { langs } from './generated/languages.ts'

export { langs }

export type Lang = (typeof langs)[number]

export const listLangs = ['as_written', ...langs] as const

export type ListLang = (typeof listLangs)[number]

export const langChoices = ['auto', ...langs] as const

export type LangChoice = (typeof langChoices)[number]

export const langFrom = ['person', 'server', 'device'] as const

export type LangFrom = (typeof langFrom)[number]

export const localeOf = (lang: Lang): string => (lang === 'en' ? 'en-GB' : lang)

const baseOf = (tag: string): string => tag.toLowerCase().split('-')[0] ?? ''

export const pickLang = (wanted: readonly string[]): Lang =>
  wanted.flatMap(
    (tag) =>
      langs.find((lang) => lang.toLowerCase() === tag.toLowerCase()) ??
      langs.find((lang) => baseOf(lang) === baseOf(tag)) ??
      [],
  )[0] ?? 'en'
