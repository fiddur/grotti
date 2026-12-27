import type { Lang } from './lang.ts'

export type UnitKind = 'weight' | 'volume' | 'count'

export interface Unit {
  id: string
  kind: UnitKind
  grams_or_ml: number
  one: Record<Lang, string>
  many: Record<Lang, string>
  also: readonly string[]
}

const measure = (
  id: string,
  kind: 'weight' | 'volume',
  grams_or_ml: number,
  sv: string,
  en: string,
  also: readonly string[] = [],
): Unit => ({ id, kind, grams_or_ml, one: { sv, en }, many: { sv, en }, also })

const count = (
  id: string,
  sv: readonly [string, string],
  en: readonly [string, string],
  also: readonly string[] = [],
): Unit => ({
  id,
  kind: 'count',
  grams_or_ml: 1,
  one: { sv: sv[0], en: en[0] },
  many: { sv: sv[1], en: en[1] },
  also,
})

export const units: readonly Unit[] = [
  measure('krm', 'volume', 1, 'krm', 'ml', ['kryddmått']),
  measure('tsk', 'volume', 5, 'tsk', 'tsp', ['tesked', 'teskedar']),
  measure('msk', 'volume', 15, 'msk', 'tbsp', ['matsked', 'matskedar']),
  measure('ml', 'volume', 1, 'ml', 'ml', ['milliliter', 'millilitre', 'milliliters', 'millilitres']),
  measure('cl', 'volume', 10, 'cl', 'cl', ['centiliter', 'centilitre', 'centiliters', 'centilitres']),
  measure('dl', 'volume', 100, 'dl', 'dl', ['deciliter', 'decilitre', 'deciliters', 'decilitres']),
  measure('l', 'volume', 1000, 'l', 'l', ['liter', 'litre', 'liters', 'litres']),
  measure('tsp', 'volume', 5, 'tsp', 'tsp', ['teaspoon', 'teaspoons']),
  measure('tbsp', 'volume', 15, 'tbsp', 'tbsp', ['tbs', 'tablespoon', 'tablespoons']),
  measure('floz', 'volume', 29.57, 'fl oz', 'fl oz', ['fluid ounce', 'fluid ounces']),
  measure('cup', 'volume', 236.6, 'cup', 'cup', ['cups']),
  measure('g', 'weight', 1, 'g', 'g', ['gram', 'grams', 'gr']),
  measure('oz', 'weight', 28.35, 'oz', 'oz', ['ounce', 'ounces']),
  measure('hg', 'weight', 100, 'hg', 'hg', ['hekto']),
  measure('lb', 'weight', 453.6, 'lb', 'lb', ['lbs', 'pound', 'pounds']),
  measure('kg', 'weight', 1000, 'kg', 'kg', ['kilo', 'kilos', 'kilogram', 'kilograms']),
  count('st', ['st', 'st'], ['pc', 'pcs'], ['styck', 'stycken', 'piece', 'pieces']),
  count(
    'pkt',
    ['pkt', 'pkt'],
    ['packet', 'packets'],
    ['paket', 'pack', 'packs', 'förp', 'frp', 'förpackning', 'förpackningar'],
  ),
  count('burk', ['burk', 'burkar'], ['can', 'cans'], ['tin', 'tins']),
  count('flaska', ['flaska', 'flaskor'], ['bottle', 'bottles']),
  count('påse', ['påse', 'påsar'], ['bag', 'bags']),
  count('ask', ['ask', 'askar'], ['box', 'boxes']),
  count('tub', ['tub', 'tuber'], ['tube', 'tubes']),
  count('rulle', ['rulle', 'rullar'], ['roll', 'rolls']),
  count('kruka', ['kruka', 'krukor'], ['pot', 'pots']),
  count('par', ['par', 'par'], ['pair', 'pairs']),
  count('knippe', ['knippe', 'knippen'], ['bunch', 'bunches'], ['knippa', 'knippor']),
  count('klyfta', ['klyfta', 'klyftor'], ['clove', 'cloves']),
  count('skiva', ['skiva', 'skivor'], ['slice', 'slices']),
  count('nypa', ['nypa', 'nypor'], ['pinch', 'pinches']),
  count('sats', ['sats', 'satser'], ['batch', 'batches']),
  count('portion', ['portion', 'portioner'], ['serving', 'servings']),
]

const plain = (text: string): string =>
  text.normalize('NFC').replaceAll('.', '').trim().toLowerCase().replaceAll(/\s+/g, ' ')

const namesOf = ({ id, one, many, also }: Unit): string[] => [
  id,
  one.sv,
  many.sv,
  ...(id === 'krm' || id === 'tsk' || id === 'msk' ? [] : [one.en, many.en]),
  ...also,
]

const byName = new Map(units.flatMap((unit) => namesOf(unit).map((name) => [name, unit] as const)))

export const findUnit = (text: string): Unit | undefined => byName.get(plain(text))

export const unitKey = (text: string | null): string | null =>
  text === null || plain(text) === '' ? null : (findUnit(text)?.id ?? plain(text))

export const unitLabel = (text: string | null, amount: number, lang: Lang): string => {
  if (text === null) return ''
  const unit = findUnit(text)
  if (unit === undefined) return text

  return amount !== 0 && Math.abs(amount) <= 1 ? unit.one[lang] : unit.many[lang]
}
