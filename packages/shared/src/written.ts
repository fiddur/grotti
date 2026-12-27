import type { Quantity } from './types.ts'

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
const NUMBER = String.raw`\d+\/\d+|\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\s*[${GLYPHS}])?|[${GLYPHS}]`
const START = new RegExp(
  String.raw`^(?:(?:ca\.?|cirka|about)\s+)?(${NUMBER})(?:\s*(?:-|–|—|to|till)\s*(${NUMBER}))?(\s*)`,
  'iu',
)
const LARGEST = 1_000_000

const partOf = (text: string): number => {
  const [over, under] = text.split('/').map((part) => Number(part.replace(',', '.')))

  return over === undefined ? Number.NaN : under === undefined ? over : over / under
}

export const readNumber = (text: string): number | undefined => {
  const glyph = [...text].find((letter) => glyphs.has(letter))
  const rest = glyph === undefined ? text : text.replace(glyph, ' ')
  const parts = rest
    .trim()
    .split(/\s+/)
    .filter((part) => part !== '')
  if (glyph === undefined && parts.length === 0) return undefined

  const value = parts.reduce((sum, part) => sum + partOf(part), glyphs.get(glyph ?? '') ?? 0)

  return Number.isFinite(value) ? value : undefined
}

export interface WrittenItem {
  name: string
  amount: number | null
  unit: string | null
}

const unitFirst = (text: string): { unit: string; name: string } | undefined =>
  [/^(\S+\s+\S+)(?:\s+(.*))?$/u, /^(\S+)(?:\s+(.*))?$/u]
    .flatMap((shape) => {
      const [, word, name = ''] = shape.exec(text) ?? []
      const unit = word === undefined ? undefined : findUnit(word)
      if (unit === undefined || (name === '' && unit.kind === 'count')) return []

      return [{ unit: unit.id, name }]
    })
    .at(0)

export const readItem = (text: string): WrittenItem => {
  const line = text.trim().replaceAll(/\s+/g, ' ')
  const only = { name: line, amount: null, unit: null }
  const [start, low, high, gap] = START.exec(line) ?? []
  if (start === undefined || low === undefined) return only

  const amount = readNumber(high ?? low)
  if (amount === undefined || amount > LARGEST) return only

  const rest = line.slice(start.length)
  const found = unitFirst(rest)
  if (found !== undefined) return { ...found, amount }

  const times = /^[x×]\s+(.+)$/iu.exec(rest)?.[1]
  if (times !== undefined) return { name: times, amount, unit: null }
  if (rest === '' || gap === '' || !/^[\p{L}"'(]/u.test(rest)) return only

  return { name: rest, amount, unit: null }
}

export const readQuantity = (text: string): Quantity | undefined => {
  const line = text.trim().replaceAll(/\s+/g, ' ')
  const [start, low, high] = START.exec(line) ?? []
  const amount = low === undefined ? undefined : readNumber(high ?? low)
  if (start === undefined || amount === undefined || amount > LARGEST) return undefined

  const unit = line.slice(start.length).trim()

  return { amount, unit: unit === '' ? null : (findUnit(unit)?.id ?? unit) }
}
