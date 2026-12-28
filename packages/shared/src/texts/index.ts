import type { Lang } from '../lang.ts'
import type { Areas } from './areas.ts'
import type { Values } from './message.ts'

import { langs, languages } from '../generated/languages.ts'
import { writeMessage } from './message.ts'

type English = typeof languages.en

export type TextKey = { [Area in keyof English]: keyof English[Area] }[keyof English]

export type Say = (key: TextKey, values?: Values) => string

const textsOf = (areas: Areas): ReadonlyMap<string, string> =>
  new Map(Object.values(areas).flatMap((area) => Object.entries(area)))

const known = new Map(
  langs.map((lang) => [lang, { texts: textsOf(languages[lang]), plurals: new Intl.PluralRules(lang) }]),
)

export const ownText = (lang: Lang, key: TextKey): string | undefined =>
  known.get(lang)?.texts.get(key) || undefined

const sayOnly =
  (lang: Lang) =>
  (key: TextKey, values: Values): string | undefined => {
    const text = ownText(lang, key)

    return text === undefined
      ? undefined
      : writeMessage(text, values, (count) => known.get(lang)?.plurals.select(count) ?? 'other')
  }

export const sayIn =
  (lang: Lang): Say =>
  (key, values = {}) =>
    sayOnly(lang)(key, values) ?? sayOnly('en')(key, values) ?? key

export const wordsIn = (lang: Lang, key: TextKey): string[] =>
  (ownText(lang, key) ?? '')
    .split(',')
    .map((word) => word.trim())
    .filter((word) => word !== '')

export const nameOfLang = (lang: Lang): string => sayIn(lang)('language_name')
