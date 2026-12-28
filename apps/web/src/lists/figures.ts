import type { Item } from '@grotti/shared'

import { addUp } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { thingFor } from '../copy/shown.ts'
import { howMuch, inTotal, pantryOf } from '../pantry/words.ts'
import { amountOf } from './words.ts'

type Reading = Pick<Here, 'lang' | 'copy' | 'say' | 'pantries'>

interface AtHome {
  is: 'known' | 'soft' | 'not_counted'
  text: string
  within: string
  thing_id: string
}

export interface Figures {
  reasons: string
  needed: string
  home: AtHome | undefined
  bought: string | undefined
}

export const reasonsOf = ({ parts }: Item): string[] => [
  ...new Set(parts.flatMap(({ label }) => label ?? [])),
]

export const isNeeded = ({ parts }: Item): boolean =>
  parts.some(({ kind }) => kind === 'need') && !parts.some(({ kind }) => kind === 'total')

const homeOf = (here: Reading, { list }: ShownList, item: Item): AtHome | undefined => {
  const { say } = here
  const pantry = pantryOf(here, list.household_id)
  if (pantry === undefined) return undefined
  const thing = thingFor(pantry.things, item)
  if (thing === undefined) {
    return { is: 'soft', text: say('not_in_pantry'), within: say('missing_at_home'), thing_id: '' }
  }
  const { id: thing_id } = thing
  const there = inTotal(thing)
  const text = howMuch(here, pantry.household_id, there)
  switch (there.level) {
    case 'not_counted':
      return { is: 'not_counted', text: say('not_counted'), within: say('not_counted_at_home'), thing_id }
    case 'out':
      return { is: 'known', text, within: say('not_at_home'), thing_id }
    case 'plenty':
      return { is: 'known', text, within: say('plenty_at_home'), thing_id }
    case 'some':
      return {
        is: 'known',
        text,
        within: there.amounts.length === 0 ? say('some_at_home') : say('at_home', { amount: text }),
        thing_id,
      }
  }
}

const boughtOf = (here: Reading, shown: ShownList, { bought }: Item): string | undefined => {
  if (bought.length === 0) return undefined
  const known = bought.flatMap(({ amount, unit }) => (amount === null ? [] : [{ amount, unit }]))

  return amountOf(here, shown, addUp(known, null))
}

export const figuresOf = (here: Reading, shown: ShownList, item: Item): Figures | undefined =>
  isNeeded(item)
    ? {
        reasons: reasonsOf(item).join(', '),
        needed: amountOf(here, shown, item.total),
        home: homeOf(here, shown, item),
        bought: boughtOf(here, shown, item),
      }
    : undefined

export const boughtText = ({ say }: Pick<Here, 'say'>, { bought }: Figures): string | undefined => {
  if (bought === undefined) return undefined

  return bought === '' ? say('bought_plain') : say('bought_amount', { amount: bought })
}

export const figuresIn = (here: Reading, figures: Figures): string => {
  const { say } = here
  const { reasons, needed, home } = figures

  return [
    needed === '' ? reasons || say('needed_plain') : say('needed_amount', { amount: needed }),
    home?.within,
    boughtText(here, figures),
  ]
    .filter((text) => text !== undefined)
    .join(', ')
}
