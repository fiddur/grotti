import type { Quantity, Recipe } from './types.ts'

import { tidy } from './amounts.ts'

export const MOST_SERVINGS = 10_000

type Written = Pick<Recipe['ingredients'][number], 'amount' | 'amount_max' | 'unit'>

export const servingsIn = ({ servings }: Pick<Recipe, 'servings'>): number =>
  servings === null || servings <= 0 ? 1 : servings

export const neededFor = ({ amount, amount_max, unit }: Written, times = 1): Quantity | null => {
  const most = amount_max ?? amount

  return most === null ? null : { amount: tidy(most * times), unit }
}

export const byggvirAnswers = ['connected', 'said_no', 'too_late', 'other_person', 'failed'] as const

export type ByggvirAnswer = (typeof byggvirAnswers)[number]
