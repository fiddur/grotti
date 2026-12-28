import type { Showing } from './shown.ts'
import type { Say } from './texts/index.ts'
import type { Compared } from './types.ts'

import { localeOf } from './lang.ts'
import { showQuantities, showQuantity } from './shown.ts'

export const isShort = ({ state }: Compared): boolean => state === 'short' || state === 'missing'

const usesSome = ({ state, needed }: Compared): boolean =>
  (state === 'short' || state === 'enough') && needed !== null && needed.amount > 0

const isShared = (thing_id: string | null, above: readonly Compared[]): boolean =>
  thing_id !== null && above.some((one) => one.thing_id === thing_id && usesSome(one))

export const statusOf = (
  { state, at_home, places, to_buy, thing_id }: Compared,
  above: readonly Compared[],
  say: Say,
  showing: Showing,
): string => {
  const amount = showQuantities(at_home, showing)
  const where = new Intl.ListFormat(localeOf(showing.lang)).format(places)
  const is_somewhere = where !== ''

  switch (state) {
    case 'missing':
      return say('recipe_missing')
    case 'always':
      return say('recipe_always')
    case 'enough':
      return amount === ''
        ? say(is_somewhere ? 'recipe_plenty' : 'recipe_plenty_home', { places: where })
        : say(is_somewhere ? 'recipe_enough' : 'recipe_enough_home', { amount, places: where })
    case 'short': {
      const short = to_buy === null ? '' : showQuantity(to_buy, showing)

      if (isShared(thing_id, above)) return say('recipe_short_shared', { short })

      return say(is_somewhere ? 'recipe_short' : 'recipe_short_home', { short, amount, places: where })
    }
    case 'some':
      return amount === ''
        ? say(is_somewhere ? 'recipe_some' : 'recipe_some_home', { places: where })
        : say(is_somewhere ? 'recipe_some_amount' : 'recipe_some_amount_home', { amount, places: where })
  }
}
