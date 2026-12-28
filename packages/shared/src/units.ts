import type { Lang } from './lang.ts'
import type { Unit } from './unit-words.ts'

import { languages } from './generated/languages.ts'
import { langs } from './lang.ts'
import { sayIn } from './texts/index.ts'
import { plain, unitsByWord } from './unit-words.ts'

export { units } from './unit-words.ts'
export type { Unit, UnitKind } from './unit-words.ts'

const byWord = unitsByWord(langs.map((lang) => languages[lang]))

export const findUnit = (text: string): Unit | undefined => byWord.get(plain(text))

export const unitKey = (text: string | null): string | null =>
  text === null || plain(text) === '' ? null : (findUnit(text)?.id ?? plain(text))

const withOneAndOther = new Set(
  langs.filter((lang) => new Intl.PluralRules(lang).resolvedOptions().pluralCategories.length === 2),
)

const asCounted = (amount: number, lang: Lang): number => {
  const size = Math.abs(amount)

  return size > 0 && size < 1 && withOneAndOther.has(lang) ? 1 : size
}

export const unitLabel = (text: string | null, amount: number, lang: Lang): string => {
  if (text === null) return ''
  const unit = findUnit(text)

  return unit === undefined ? text : sayIn(lang)(`unit_${unit.name}`, { count: asCounted(amount, lang) })
}
