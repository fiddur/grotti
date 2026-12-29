import type { InputOf, Item, NewItem, NewThing, Quantity, Thing } from '@grotti/shared'

import type { Deps } from '../deps.ts'

import { openHouse } from './house.ts'

const amounts = (all: readonly Quantity[]) =>
  all.map(({ amount, unit }) => `${amount} ${unit ?? 'st'}`).join(' + ')

export const only = <One>(all: readonly One[]): One => {
  const [one] = all
  if (one === undefined || all.length > 1) throw new Error(`Expected one, not ${all.length}`)

  return one
}

export const openHome = (overrides: Partial<Deps> = {}) => {
  const house = openHouse(overrides)
  const { ask, elin, household_id, list_id } = house
  const items = async (who = elin) => (await ask(who, 'get_list', { list_id })).items
  const itemCalled = async (name: string, who = elin): Promise<Item> =>
    only((await items(who)).filter((one) => one.name === name))
  const things = async () => (await ask(elin, 'get_pantry', { household_id })).things
  const thingCalled = async (name: string): Promise<Thing> =>
    only((await things()).filter((one) => one.name === name))
  const add = async (...all: NewItem[]) => ask(elin, 'add_items', { list_id, items: all })
  const have = async (...all: NewThing[]) => ask(elin, 'add_things', { household_id, things: all })
  const place = async (name: string) =>
    only((await ask(elin, 'add_place', { household_id, name })).places.filter((one) => one.name === name)).id
  const merge = async (
    [name, other]: [string, string],
    more: Partial<InputOf<'merge_items'>> = {},
    who = elin,
  ) =>
    ask(who, 'merge_items', {
      list_id,
      item_id: (await itemCalled(name)).id,
      other_id: (await itemCalled(other)).id,
      ...more,
    })
  const mergeInPantry = async ([name, other]: [string, string]) =>
    ask(elin, 'merge_things', {
      thing_id: (await thingCalled(name)).id,
      other_id: (await thingCalled(other)).id,
    })
  const shown = async () =>
    (await items())
      .map(({ name, to_buy, ticks }) => `${ticks.length > 0 ? 'x ' : ''}${name} ${amounts(to_buy)}`.trim())
      .toSorted()
  const stockOf = ({ stock }: Thing) =>
    Object.fromEntries(stock.map((one) => [one.place_id ?? 'nowhere', amounts(one.amounts) || one.level]))

  return {
    ...house,
    items,
    itemCalled,
    things,
    thingCalled,
    add,
    have,
    place,
    merge,
    mergeInPantry,
    shown,
    stockOf,
  }
}
