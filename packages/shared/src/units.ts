import type { languages } from './generated/languages.ts'
import type { Lang } from './lang.ts'

import { langs } from './lang.ts'
import { ownText, sayIn, wordsIn } from './texts/index.ts'
import { formsOf } from './texts/message.ts'

export type UnitKind = 'weight' | 'volume' | 'count'

type NameOf<Key> = Key extends `unit_${infer Name}` ? Name : never

export interface Unit {
  id: string
  kind: UnitKind
  grams_or_ml: number
  name: NameOf<keyof typeof languages.en.units>
}

export const units: readonly Unit[] = [
  { id: 'krm', kind: 'volume', grams_or_ml: 1, name: 'krm' },
  { id: 'tsk', kind: 'volume', grams_or_ml: 5, name: 'tsk' },
  { id: 'msk', kind: 'volume', grams_or_ml: 15, name: 'msk' },
  { id: 'ml', kind: 'volume', grams_or_ml: 1, name: 'ml' },
  { id: 'cl', kind: 'volume', grams_or_ml: 10, name: 'cl' },
  { id: 'dl', kind: 'volume', grams_or_ml: 100, name: 'dl' },
  { id: 'l', kind: 'volume', grams_or_ml: 1000, name: 'l' },
  { id: 'tsp', kind: 'volume', grams_or_ml: 5, name: 'tsp' },
  { id: 'tbsp', kind: 'volume', grams_or_ml: 15, name: 'tbsp' },
  { id: 'floz', kind: 'volume', grams_or_ml: 29.57, name: 'floz' },
  { id: 'cup', kind: 'volume', grams_or_ml: 236.6, name: 'cup' },
  { id: 'g', kind: 'weight', grams_or_ml: 1, name: 'g' },
  { id: 'oz', kind: 'weight', grams_or_ml: 28.35, name: 'oz' },
  { id: 'hg', kind: 'weight', grams_or_ml: 100, name: 'hg' },
  { id: 'lb', kind: 'weight', grams_or_ml: 453.6, name: 'lb' },
  { id: 'kg', kind: 'weight', grams_or_ml: 1000, name: 'kg' },
  { id: 'st', kind: 'count', grams_or_ml: 1, name: 'piece' },
  { id: 'pkt', kind: 'count', grams_or_ml: 1, name: 'packet' },
  { id: 'burk', kind: 'count', grams_or_ml: 1, name: 'can' },
  { id: 'flaska', kind: 'count', grams_or_ml: 1, name: 'bottle' },
  { id: 'påse', kind: 'count', grams_or_ml: 1, name: 'bag' },
  { id: 'ask', kind: 'count', grams_or_ml: 1, name: 'box' },
  { id: 'tub', kind: 'count', grams_or_ml: 1, name: 'tube' },
  { id: 'rulle', kind: 'count', grams_or_ml: 1, name: 'roll' },
  { id: 'kruka', kind: 'count', grams_or_ml: 1, name: 'pot' },
  { id: 'par', kind: 'count', grams_or_ml: 1, name: 'pair' },
  { id: 'knippe', kind: 'count', grams_or_ml: 1, name: 'bunch' },
  { id: 'klyfta', kind: 'count', grams_or_ml: 1, name: 'clove' },
  { id: 'skiva', kind: 'count', grams_or_ml: 1, name: 'slice' },
  { id: 'nypa', kind: 'count', grams_or_ml: 1, name: 'pinch' },
  { id: 'sats', kind: 'count', grams_or_ml: 1, name: 'batch' },
  { id: 'portion', kind: 'count', grams_or_ml: 1, name: 'serving' },
]

const plain = (text: string): string =>
  text.normalize('NFC').replaceAll('.', '').trim().toLowerCase().replaceAll(/\s+/g, ' ')

const wordsFor = ({ name }: Unit, lang: Lang): string[] => {
  const label = ownText(lang, `unit_${name}`)

  return [...(label === undefined ? [] : formsOf(label)), ...wordsIn(lang, `written_${name}`)]
}

const byName = new Map(
  [
    ...units.map((unit) => [unit.id, unit] as const),
    ...langs.flatMap((lang) =>
      units.flatMap((unit) => wordsFor(unit, lang).map((word) => [plain(word), unit] as const)),
    ),
  ].toReversed(),
)

export const findUnit = (text: string): Unit | undefined => byName.get(plain(text))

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
