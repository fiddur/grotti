import type { Item, Thing } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { newId } from '../copy/new-id.ts'

type List = ShownList['list']

export const listsFor = ({ lists }: Pick<Here, 'lists'>, household_id: string): List[] =>
  lists
    .map(({ list }) => list)
    .filter((list) => list.household_id === household_id)
    .toSorted((one, other) => one.name.localeCompare(other.name))

const keyFor = (household_id: string): string => `grotti_add_to_${household_id}`

export const keepListFor = (household_id: string, list_id: string): void =>
  localStorage.setItem(keyFor(household_id), list_id)

export const listFor = (lists: readonly List[], household_id: string): List | undefined => {
  const kept = localStorage.getItem(keyFor(household_id))

  return lists.find(({ id }) => id === kept) ?? lists[0]
}

export const isJustAdded = (
  added: ReadonlySet<string>,
  { id, parts, comments, ticks, touches }: Item,
): boolean =>
  added.has(id) &&
  parts.length === 1 &&
  comments.length === 0 &&
  ticks.length === 0 &&
  touches.every(({ did }) => did === 'added')

export const useToList = (here: Here, household_id: string) => {
  const { live } = here
  const lists = listsFor(here, household_id)
  const [chosen_id, setChosen] = useState(() => listFor(lists, household_id)?.id)
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  const chosen = lists.find(({ id }) => id === chosen_id) ?? lists[0]

  return {
    lists,
    chosen,
    choose: (list_id: string) => {
      keepListFor(household_id, list_id)
      setChosen(list_id)
    },
    add: async ({ id: thing_id, name }: Pick<Thing, 'id' | 'name'>, { id: list_id }: List) => {
      const id = newId()
      setAdded((before) => new Set([...before, id]))
      await live.make({ operation: 'add_items', input: { list_id, items: [{ id, name, thing_id }] } })
    },
    undo: async ({ id: item_id, list_id }: Item) =>
      live.make({ operation: 'remove_item', input: { list_id, item_id } }),
    isJustAdded: (item: Item) => isJustAdded(added, item),
  }
}

export type ToList = ReturnType<typeof useToList>
