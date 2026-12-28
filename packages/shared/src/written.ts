import type { TextKey } from './texts/index.ts'
import type { Quantity } from './types.ts'

import { langs } from './lang.ts'
import { wordsIn } from './texts/index.ts'
import { findUnit } from './units.ts'

const glyphs = new Map([
  ['½', 1 / 2],
  ['⅓', 1 / 3],
  ['⅔', 2 / 3],
  ['¼', 1 / 4],
  ['¾', 3 / 4],
  ['⅛', 1 / 8],
])

const GLYPHS = [...glyphs.keys()].join('')
const NUMBER = String.raw`\d+\/\d+|(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d+)?(?: ?[${GLYPHS}]| \d+\/\d+)?|[${GLYPHS}]`
const eitherOf = (key: TextKey): string =>
  langs
    .flatMap((lang) => wordsIn(lang, key))
    .map((word) => word.replaceAll(/[$()*+./?[\\\]^{|}]/g, String.raw`\$&`))
    .join('|')
const START = new RegExp(
  String.raw`^(?:(?:${eitherOf('written_about')}) )?(${NUMBER})(?: ?(-|–|—|${eitherOf('written_to')}) ?(${NUMBER}))?( ?)`,
  'iu',
)
const OF = new RegExp(String.raw`^(?:${eitherOf('written_of')}) (?=.)`, 'iu')
const UNIT = new RegExp(String.raw`^\p{L}[^\d+${GLYPHS}]*$`, 'u')
const LARGEST = 1_000_000
const LARGEST_PART = 16
const LONGEST_UNIT = 40

const oneLine = (text: string): string => text.normalize('NFC').trim().replaceAll(/\s+/g, ' ')

const partOf = (text: string): number => {
  const [over = '', under] = text.replace(',', '.').split('/')
  if (under === undefined) return Number(over)

  return Number(over) < Number(under) && Number(under) <= LARGEST_PART
    ? Number(over) / Number(under)
    : Number.NaN
}

const WHOLE = new RegExp(String.raw`^([\d ]*\d(?:[.,]\d+)?)?(?: ?([${GLYPHS}])| (\d+\/\d+))?$`, 'u')

export const readNumber = (text: string): number | undefined => {
  const line = oneLine(text)
  if (!new RegExp(`^(?:${NUMBER})$`, 'u').test(line)) return undefined
  const [, whole = '0', glyph, part = '0'] = WHOLE.exec(line) ?? [line, '0', undefined, line]

  const value = partOf(whole.replaceAll(' ', '')) + (glyphs.get(glyph ?? '') ?? 0) + partOf(part)

  return Number.isFinite(value) ? value : undefined
}

interface Started {
  amount: number
  rest: string
  is_apart: boolean
}

const highest = (low: number, between: string, high: number): number =>
  between === '-' && Number.isInteger(low) && low > 0 && high < 1 ? low + high : Math.max(low, high)

const readStart = (line: string): Started | undefined => {
  const [start, low, between = '', high, gap] = START.exec(line) ?? []
  if (start === undefined || low === undefined) return undefined

  const from = readNumber(low)
  const to = high === undefined ? from : readNumber(high)
  if (from === undefined || to === undefined) return undefined

  const amount = highest(from, between, to)
  if (amount > LARGEST) return undefined

  return { amount, rest: line.slice(start.length), is_apart: gap !== '' }
}

export interface WrittenItem {
  name: string
  amount: number | null
  unit: string | null
}

const unitFirst = (text: string): { unit: string; name: string } | undefined =>
  [/^(\S+ \S+)(?: (.*))?$/u, /^(\S+)(?: (.*))?$/u]
    .flatMap((shape) => {
      const [, word, name = ''] = shape.exec(text) ?? []
      const unit = word === undefined ? undefined : findUnit(word)
      if (unit === undefined || (name === '' && unit.kind === 'count')) return []

      return [{ unit: unit.id, name: name.replace(OF, '') }]
    })
    .at(0)

export const readItem = (text: string): WrittenItem => {
  const line = oneLine(text)
  const only = { name: line, amount: null, unit: null }
  const started = readStart(line)
  if (started === undefined) return only

  const { amount, rest, is_apart } = started
  const found = unitFirst(rest)
  if (found !== undefined) return { ...found, amount }

  const times = /^[x×] (.+)$/iu.exec(rest)?.[1]
  if (times !== undefined) return { name: times, amount, unit: null }

  return is_apart && /^[\p{L}"'(]/u.test(rest) ? { name: rest, amount, unit: null } : only
}

export const readQuantity = (text: string): Quantity | undefined => {
  const started = readStart(oneLine(text))
  if (started === undefined) return undefined

  const { amount, rest, is_apart } = started
  if (rest === '') return { amount, unit: null }

  const unit = findUnit(rest)?.id
  if (unit !== undefined) return { amount, unit }

  return is_apart && UNIT.test(rest) && rest.length <= LONGEST_UNIT ? { amount, unit: rest } : undefined
}
