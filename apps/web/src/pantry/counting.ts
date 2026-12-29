import type { Quantity, Stock } from '@grotti/shared'

import { amountInput, countInput, readAmount } from './amounts.ts'

type Level = 'plenty' | 'some' | 'out'

type Shown = Pick<Stock, 'level' | 'amounts'>

export const countAgain = ({ level, amounts }: Shown) => {
  const [amount = null, ...more] = level === 'some' ? amounts : []

  return more.length > 0 ? undefined : { level: 'some' as const, ...amountInput(amount) }
}

export type Counted = NonNullable<ReturnType<typeof countAgain>> | { level: Level }

export interface Going {
  text: string
  over: Stock['level']
}

export const levelShown = (level: Stock['level'], going: Going | undefined): Stock['level'] => {
  const quantity = going?.over === level ? readAmount(going.text) : undefined

  return quantity === undefined ? level : countInput(quantity).level
}

export const isUnreadable = (going: Going | undefined): boolean =>
  going !== undefined && readAmount(going.text) === undefined

export const createCounting = (save: (counted: Counted) => Promise<void>) => {
  const state: { saving: { counted: Counted } | undefined } = { saving: undefined }

  const count = (counted: Counted) => {
    const saving = { counted }
    state.saving = saving
    void save(counted).finally(() => {
      if (state.saving === saving) state.saving = undefined
    })
  }

  return {
    write: (quantity: Quantity | null) => count(countInput(quantity)),
    choose: (wanted: Level, shown: Shown): boolean => {
      const level = state.saving?.counted.level
      if (wanted === 'some' && level === 'some') return false
      const counted =
        wanted === 'some'
          ? countAgain(level === undefined ? shown : { level, amounts: [] })
          : { level: wanted }
      if (counted === undefined) return false
      count(counted)

      return true
    },
  }
}
