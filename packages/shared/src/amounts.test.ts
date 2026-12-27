import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import addCases from '../../../amount-cases/add.json' with { type: 'json' }
import atHomeCases from '../../../amount-cases/at-home.json' with { type: 'json' }
import readCases from '../../../amount-cases/read.json' with { type: 'json' }
import showCases from '../../../amount-cases/show.json' with { type: 'json' }
import toBuyCases from '../../../amount-cases/to-buy.json' with { type: 'json' }
import { addUp, compareWithHome, takeAway, whatToBuy } from './amounts.ts'
import { EnoughSchema, ItemPartKindSchema, QuantitySchema, StockLevelSchema } from './schemas/index.ts'
import { showQuantities, showQuantity } from './shown.ts'
import { findUnit, units } from './units.ts'
import { readItem, readNumber, readQuantity } from './written.ts'

const maybe = { amount: z.number().nullable(), unit: z.string().nullable() }
const stock = z.array(z.object({ level: StockLevelSchema, amounts: z.array(QuantitySchema) }))
const density = z.number().nullable()

const AddCases = z.array(
  z.object({
    about: z.string(),
    quantities: z.array(QuantitySchema),
    grams_per_dl: density,
    sum: z.array(QuantitySchema),
  }),
)
const ToBuyCases = z.array(
  z.object({
    about: z.string(),
    parts: z.array(z.object({ kind: ItemPartKindSchema, ...maybe })),
    bought: z.array(z.object(maybe)),
    stock,
    grams_per_dl: density,
    total: z.array(QuantitySchema),
    to_buy: z.array(QuantitySchema),
    enough: z.boolean(),
  }),
)
const AtHomeCases = z.array(
  z.object({
    about: z.string(),
    needed: QuantitySchema.nullable(),
    stock,
    grams_per_dl: density,
    always_at_home: z.boolean(),
    state: EnoughSchema,
    to_buy: QuantitySchema.nullable(),
  }),
)

const shuffled = <One>(all: readonly One[]): One[] =>
  all
    .map((one) => ({ one, place: Math.random() }))
    .toSorted((a, b) => a.place - b.place)
    .map(({ one }) => one)

describe('units', () => {
  it('has each name only once', () => {
    const names = units.flatMap(({ id, one, many, also }) => [
      ...new Set([id, one.sv, many.sv, ...also].map((name) => name.toLowerCase())),
    ])

    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([])
    expect(units.filter(({ id }) => findUnit(id)?.id !== id)).toEqual([])
  })
})

describe('reading what someone wrote', () => {
  it.each(readCases)('reads “$text”', ({ text, item }) => {
    expect(readItem(text)).toEqual(item)
  })

  it.each([
    ['300 g', { amount: 300, unit: 'g' }],
    ['1,5', { amount: 1.5, unit: null }],
    ['2 paket', { amount: 2, unit: 'pkt' }],
    ['2 back', { amount: 2, unit: 'back' }],
    ['lite', undefined],
    ['', undefined],
  ])('reads “%s” as an amount', (text, quantity) => {
    expect(readQuantity(text)).toEqual(quantity)
  })

  it('knows when there is no number', () => {
    expect(['', ' ', 'två', '1/0'].map(readNumber)).toEqual([undefined, undefined, undefined, undefined])
  })
})

describe('adding up', () => {
  it.each(AddCases.parse(addCases))('$about', ({ quantities, grams_per_dl, sum }) => {
    expect(addUp(quantities, grams_per_dl)).toEqual(sum)
    expect(addUp(quantities.toReversed(), grams_per_dl)).toEqual(sum)
  })

  it('gives the same in any order', () => {
    const quantities = units.flatMap(({ id }, at) => [
      { amount: at / 7, unit: id },
      { amount: at / 3, unit: id },
      { amount: at / 9, unit: null },
    ])

    for (const grams_per_dl of [null, 60, 103]) {
      const sum = addUp(quantities, grams_per_dl)
      for (let time = 0; time < 50; time += 1) {
        expect(addUp(shuffled(quantities), grams_per_dl)).toEqual(sum)
      }
    }
  })

  it('takes away what is there', () => {
    const needed = [
      { amount: 1, unit: 'l' },
      { amount: 2, unit: 'pkt' },
    ]

    expect(takeAway(needed, [{ amount: 7, unit: 'dl' }], null)).toEqual([
      { amount: 0.3, unit: 'l' },
      { amount: 2, unit: 'pkt' },
    ])
    expect(takeAway(needed, needed, null)).toEqual([])
  })
})

describe('what to buy', () => {
  it.each(ToBuyCases.parse(toBuyCases))('$about', ({ about: _, total, to_buy, enough, ...item }) => {
    expect(whatToBuy(item)).toEqual({ total, to_buy, enough })
  })
})

describe('a recipe compared with what is at home', () => {
  it.each(AtHomeCases.parse(atHomeCases))('$about', ({ about: _, state, to_buy, ...ingredient }) => {
    expect(compareWithHome(ingredient)).toEqual({ state, to_buy })
  })
})

describe('showing', () => {
  it.each(showCases)('shows $quantity.amount $quantity.unit', ({ quantity, kitchen, metric }) => {
    expect({
      sv: showQuantity(quantity, { lang: 'sv', measures: 'kitchen' }),
      en: showQuantity(quantity, { lang: 'en', measures: 'kitchen' }),
    }).toEqual(kitchen)
    expect({
      sv: showQuantity(quantity, { lang: 'sv', measures: 'metric' }),
      en: showQuantity(quantity, { lang: 'en', measures: 'metric' }),
    }).toEqual(metric)
  })

  it('shows what does not convert side by side', () => {
    const quantities = [
      { amount: 500, unit: 'g' },
      { amount: 2, unit: 'pkt' },
    ]

    expect(showQuantities(quantities, { lang: 'sv', measures: 'kitchen' })).toBe('500 g + 2 pkt')
  })
})
