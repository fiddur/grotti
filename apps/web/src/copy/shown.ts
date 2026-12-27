import type { Author, Item, ItemDeed, ListSummary, Made, NewItem, Person, Section } from '@grotti/shared'

import { hasId, mergeItem, nameKey, withTotals } from '@grotti/shared'

import type { Copy, HeldList } from './copy.ts'
import type { Waiting } from './waiting.ts'

import { unsentIn } from './copy.ts'

export interface ShownList {
  list: ListSummary
  sections: Section[]
  items: Item[]
  unsent: ReadonlySet<string>
}

export const authorOf = ({ id, name }: Person): Author => ({
  id,
  name,
  kind: 'person',
  account_id: id,
  through: null,
})

interface Doing {
  waiting: Waiting
  made: Made
}

export const isTicked = ({ ticks }: Item): boolean => ticks.length > 0

export const clearable = (items: readonly Item[]): Item[] =>
  items.filter((item) => isTicked(item) && item.kept === null)

const doingsIn = (copy: Copy): Doing[] => {
  const { person, seen } = copy
  if (person === null) return []

  return unsentIn(copy).map((waiting, at) => ({
    waiting,
    made: { seq: seen + 1 + at, seen: waiting.seen, by: authorOf(person), at: waiting.made_at },
  }))
}

interface Building {
  items: Item[]
  unsent: string[]
}

const put = ({ items, unsent }: Building, item: Item): Building => ({
  items: items.some(({ id }) => id === item.id)
    ? items.map((one) => (one.id === item.id ? item : one))
    : [...items, item],
  unsent: [...unsent, item.id],
})

const sectionBefore = (items: readonly Item[], name: string): string | null =>
  items.find((item) => item.section_id !== null && nameKey(item.name) === nameKey(name))?.section_id ?? null

const withNew = (building: Building, list_id: string, { waiting, made }: Doing, news: readonly NewItem[]) =>
  news.reduce((so_far, wanted, at) => {
    const id = wanted.id ?? `${waiting.id}-${at}`
    const item = mergeItem(so_far.items, made, {
      list_id,
      deed: {
        did: 'added',
        id,
        name: wanted.name,
        thing_id: wanted.thing_id ?? null,
        section_id: wanted.section_id ?? sectionBefore(so_far.items, wanted.name),
        part: {
          id: `${waiting.id}-${at}`,
          kind: wanted.recipe_name === undefined ? 'added' : 'recipe',
          amount: wanted.amount ?? null,
          unit: wanted.unit ?? null,
          label: wanted.recipe_name ?? null,
          url: wanted.recipe_url ?? null,
        },
      },
    })

    return item === null ? so_far : put(so_far, withTotals(item, null))
  }, building)

const withDeed = (building: Building, { made }: Doing, item: Item | undefined, deed: ItemDeed): Building => {
  if (item === undefined) return building
  const changed = mergeItem([item], made, { list_id: item.list_id, item_id: item.id, deed })

  return changed === null ? building : put(building, withTotals(changed, null))
}

const deedOn = (waiting: Waiting): { item_id: string | undefined; deed: ItemDeed } | undefined => {
  switch (waiting.operation) {
    case 'update_item': {
      const { item_id, name, section_id } = waiting.input

      return {
        item_id,
        deed: {
          did: 'details',
          ...(name === undefined ? {} : { name }),
          ...(section_id === undefined ? {} : { section_id: section_id === '' ? null : section_id }),
        },
      }
    }
    case 'set_item_amount': {
      const { item_id, amount, unit } = waiting.input

      return { item_id, deed: { did: 'amount', part_id: waiting.id, amount, unit } }
    }
    case 'tick_item':
      return { item_id: waiting.input.item_id, deed: { did: 'ticked' } }
    case 'untick_item':
      return { item_id: waiting.input.item_id, deed: { did: 'unticked' } }
    case 'remove_item':
      return { item_id: waiting.input.item_id, deed: { did: 'removed' } }
    case 'resolve_kept':
      return { item_id: waiting.input.item_id, deed: { did: waiting.input.keep ? 'kept' : 'removed' } }
    case 'add_comment': {
      const { id = waiting.id, item_id, text } = waiting.input

      return { item_id, deed: { did: 'commented', comment_id: id, text } }
    }
    default:
      return undefined
  }
}

const withCleared = (building: Building, doing: Doing, item_ids: readonly string[] | undefined): Building =>
  building.items
    .filter((item) => isTicked(item) && (item_ids?.some((id) => hasId(item, id)) ?? true))
    .reduce((so_far, item) => withDeed(so_far, doing, item, { did: 'cleared' }), building)

const doneTo = (building: Building, list_id: string, doing: Doing): Building => {
  const { waiting } = doing
  switch (waiting.operation) {
    case 'add_items':
      return waiting.input.list_id === list_id
        ? withNew(building, list_id, doing, waiting.input.items)
        : building
    case 'clear_ticked':
      return waiting.input.list_id === list_id
        ? withCleared(building, doing, waiting.input.item_ids)
        : building
    case 'delete_comment': {
      const { comment_id } = waiting.input
      const item = building.items.find(({ comments }) => comments.some(({ id }) => id === comment_id))

      return withDeed(building, doing, item, { did: 'comment_deleted', comment_id })
    }
    default: {
      const on = deedOn(waiting)
      const id = on?.item_id
      if (on === undefined || id === undefined) return building

      return withDeed(
        building,
        doing,
        building.items.find((item) => hasId(item, id)),
        on.deed,
      )
    }
  }
}

export const isLeft = (item: Item): boolean => !isTicked(item) && !item.enough

const sectionsOf = ({ households }: Copy, { list, sections }: HeldList): Section[] =>
  households.find(({ id }) => id === list.household_id)?.sections ?? sections

const compareAdded = (one: Item, other: Item): number =>
  Date.parse(one.added_at) - Date.parse(other.added_at) || (one.id < other.id ? -1 : 1)

const showing = (copy: Copy, held: HeldList, doings: readonly Doing[]): ShownList => {
  const all = doings.reduce<Building>((so_far, doing) => doneTo(so_far, held.list.id, doing), {
    items: held.items,
    unsent: [],
  })
  const items = all.items.filter(({ removed }) => removed === null).toSorted(compareAdded)

  return {
    list: { ...held.list, left: items.filter(isLeft).length, ticked: items.filter(isTicked).length },
    sections: sectionsOf(copy, held),
    items,
    unsent: new Set(all.unsent),
  }
}

export const shownLists = (copy: Copy): ShownList[] => {
  const doings = doingsIn(copy)

  return copy.lists.map((held) => showing(copy, held, doings))
}

export const boughtBefore = ({ lists }: Copy, list_id: string): string[] => {
  const held = lists.find(({ list }) => list.id === list_id)
  const names = (held?.items ?? [])
    .filter(({ removed }) => removed?.did === 'cleared' || removed?.did === 'put_away')
    .map(({ name }) => name)

  return [...new Map(names.map((name) => [nameKey(name), name])).values()]
}
