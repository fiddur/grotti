import type { languages } from './generated/languages.ts'
import type { Areas } from './texts/areas.ts'

import { formsOf, wordsOf } from './texts/message.ts'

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

export const plain = (text: string): string =>
  text.normalize('NFC').replaceAll('.', '').trim().toLowerCase().replaceAll(/\s+/g, ' ')

interface Said {
  key: string
  words: string[]
}

const saidFor = ({ name }: Unit, { units: names, written }: Areas): Said[] => {
  const label = names?.[`unit_${name}`]

  return [
    { key: `unit_${name}`, words: label === undefined || label === '' ? [] : formsOf(label) },
    { key: `written_${name}`, words: wordsOf(written?.[`written_${name}`]) },
  ]
}

export const unitsByWord = (languages: readonly Areas[]): ReadonlyMap<string, Unit> =>
  new Map(
    [
      ...units.map((unit) => [unit.id, unit] as const),
      ...languages.flatMap((language) =>
        units.flatMap((unit) =>
          saidFor(unit, language).flatMap(({ words }) => words.map((word) => [plain(word), unit] as const)),
        ),
      ),
    ].toReversed(),
  )

const isAsMuch = (one: Unit, other: Unit): boolean =>
  one === other || (one.kind !== 'count' && one.kind === other.kind && one.grams_or_ml === other.grams_or_ml)

export const mixedUpUnits = (language: Areas, all: readonly Areas[]): string[] => {
  const byWord = unitsByWord(all)

  return units.flatMap((unit) =>
    saidFor(unit, language).flatMap(({ key, words }) =>
      words.flatMap((word) => {
        const read = byWord.get(plain(word))

        return read === undefined || isAsMuch(read, unit)
          ? []
          : [`${key} has ${word}, which already means ${read.name}`]
      }),
    ),
  )
}
