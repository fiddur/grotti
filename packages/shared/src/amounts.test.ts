import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import addCases from '../../../amount-cases/add.json' with { type: 'json' }
import atHomeCases from '../../../amount-cases/at-home.json' with { type: 'json' }
import needsToSettleCases from '../../../amount-cases/needs-to-settle.json' with { type: 'json' }
import readQuantityCases from '../../../amount-cases/read-quantity.json' with { type: 'json' }
import readCases from '../../../amount-cases/read.json' with { type: 'json' }
import recipeRowCases from '../../../amount-cases/recipe-rows.json' with { type: 'json' }
import settleCases from '../../../amount-cases/settle.json' with { type: 'json' }
import showCases from '../../../amount-cases/show.json' with { type: 'json' }
import takeAwayCases from '../../../amount-cases/take-away.json' with { type: 'json' }
import toBuyCases from '../../../amount-cases/to-buy.json' with { type: 'json' }
import unitCases from '../../../amount-cases/units.json' with { type: 'json' }
import {
  addUp,
  compareRowsWithHome,
  compareWithHome,
  leftOfEachNeed,
  needsToSettle,
  takeAway,
  whatToBuy,
} from './amounts.ts'
import { EnoughSchema, ItemPartKindSchema, QuantitySchema, StockLevelSchema } from './schemas/index.ts'
import { showQuantities, showQuantity } from './shown.ts'
import { findUnit, unitLabel, units } from './units.ts'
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
const TakeAwayCases = z.array(
  z.object({
    about: z.string(),
    needed: z.array(QuantitySchema),
    there: z.array(QuantitySchema),
    grams_per_dl: density,
    left: z.array(QuantitySchema),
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
const SettleCases = z.array(
  z.object({
    about: z.string(),
    needs: z.array(z.object({ ...maybe, bought: z.array(z.object(maybe)) })),
    stock,
    grams_per_dl: density,
    left: z.array(z.array(z.object(maybe))),
  }),
)
const NeedsToSettleCases = z.array(
  z.object({
    about: z.string(),
    needs: z.array(z.object(maybe)),
    put: z.array(z.object(maybe)),
    grams_per_dl: density,
    settle: z.array(z.boolean()),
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
const RecipeRowCases = z.array(
  z.object({
    about: z.string(),
    rows: z.array(QuantitySchema.nullable()),
    stock,
    grams_per_dl: density,
    always_at_home: z.boolean(),
    found: z.array(z.object({ state: EnoughSchema, to_buy: QuantitySchema.nullable() })),
  }),
)

const random = (seed: number) => {
  let state = seed

  return () => {
    state = (state * 48_271) % 2_147_483_647
    return state / 2_147_483_647
  }
}

const next = random(7)
const shuffled = <One>(all: readonly One[]): One[] =>
  all
    .map((one) => ({ one, place: next() }))
    .toSorted((a, b) => a.place - b.place)
    .map(({ one }) => one)

describe('units', () => {
  it('are the ones in the cases', () => {
    const facts = unitCases.map(({ id, kind, grams_or_ml }) => ({ id, kind, grams_or_ml }))

    expect(units.map(({ id, kind, grams_or_ml }) => ({ id, kind, grams_or_ml }))).toEqual(facts)
  })

  it.each(unitCases)('shows and reads $id', ({ id, one, many, also }) => {
    const shown = (['sv', 'en'] as const).map((lang) =>
      [1, 1 / 2, 2, 0].map((size) => unitLabel(id, size, lang)),
    )

    expect(shown).toEqual([
      [one.sv, one.sv, many.sv, many.sv],
      [one.en, one.en, many.en, many.en],
    ])
    expect([id, one.sv, many.sv, ...also].filter((word) => findUnit(word)?.id !== id)).toEqual([])
  })
})

describe('reading what someone wrote', () => {
  it.each(readCases)('reads “$text”', ({ text, item }) => {
    expect(readItem(text)).toEqual(item)
  })

  it.each(readQuantityCases)('reads “$text” as an amount', ({ text, quantity }) => {
    expect(readQuantity(text) ?? null).toEqual(quantity)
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

  it('gives the same in any order when decimals do not add up evenly', () => {
    const quantities = [0.2, 1.1, 1.1, 0.7].map((amount) => ({ amount, unit: 'dl' }))

    for (let time = 0; time < 50; time += 1) {
      expect(addUp(shuffled([...quantities, { amount: 155, unit: 'g' }]), 50)).toEqual([
        { amount: 310, unit: 'g' },
      ])
    }
  })
})

describe('taking away', () => {
  it.each(TakeAwayCases.parse(takeAwayCases))('$about', ({ needed, there, grams_per_dl, left }) => {
    expect(takeAway(needed, there, grams_per_dl)).toEqual(left)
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

  it.each(RecipeRowCases.parse(recipeRowCases))('$about', ({ rows, found, ...home }) => {
    expect(compareRowsWithHome(rows, home)).toEqual(found)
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

describe('what to note as bought when needs are settled', () => {
  it.each(SettleCases.parse(settleCases))('$about', ({ needs, left, ...home }) => {
    expect(leftOfEachNeed(needs, home)).toEqual(left)
  })

  it.each(SettleCases.parse(settleCases))(
    'leaves nothing to buy: $about',
    ({ needs, left, stock: held, grams_per_dl }) => {
      const { enough } = whatToBuy({
        parts: needs.map(({ amount, unit }) => ({ kind: 'need', amount, unit })),
        bought: [...needs.flatMap(({ bought }) => bought), ...left.flat()],
        stock: held,
        grams_per_dl,
      })

      expect(enough).toBe(true)
    },
  )
})

describe('which needs to settle when the pantry cannot count what was put away for them', () => {
  it.each(NeedsToSettleCases.parse(needsToSettleCases))('$about', ({ needs, put, grams_per_dl, settle }) => {
    expect(needsToSettle(needs, put, grams_per_dl)).toEqual(settle)
  })
})
