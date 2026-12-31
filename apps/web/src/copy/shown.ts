import type {
  Author,
  Item,
  ItemDeed,
  Label,
  ListSummary,
  NewItem,
  Person,
  Place,
  PutAway,
  Section,
  Thing,
} from '@grotti/shared'

import {
  hasId,
  isPutAwayAlready,
  mergeItem,
  nameHere,
  nameIn,
  nameKey,
  namesBeside,
  sectionWith,
  thingIdAfter,
  withTotals,
} from '@grotti/shared'

import type { Copy, HeldList, HeldPantry } from './copy.ts'
import type { Building, Doing } from './shown-things.ts'
import type { Waiting } from './waiting.ts'

import { unsentIn } from './copy.ts'
import { doneInPantry, put, putInPantry } from './shown-things.ts'

export interface ShownList {
  list: ListSummary
  sections: Section[]
  labels: Label[]
  items: Item[]
  unsent: ReadonlySet<string>
}

export interface ShownPantry {
  household_id: string
  places: Place[]
  sections: Section[]
  things: Thing[]
  unsent: ReadonlySet<string>
}

export interface Shown {
  lists: ShownList[]
  pantries: ShownPantry[]
}

export const authorOf = ({ id, name }: Person): Author => ({
  id,
  name,
  kind: 'person',
  account_id: id,
  through: null,
})

export const isTicked = ({ ticks }: Item): boolean => ticks.length > 0

export const clearable = (items: readonly Item[]): Item[] =>
  items.filter((item) => isTicked(item) && item.kept === null)

const NOT_MADE_YET = 'new '

export const isMade = (section_id: string): boolean => !section_id.startsWith(NOT_MADE_YET)

const sectionsHeld = ({ households }: Copy, { list, sections }: HeldList): Section[] =>
  households.find(({ id }) => id === list.household_id)?.sections ?? sections

const labelsHeld = ({ households }: Copy, { list, labels = [] }: HeldList): Label[] =>
  households.find(({ id }) => id === list.household_id)?.labels ?? labels

const isIn = ({ list }: HeldList, list_id: string): boolean => list.id === list_id

const sectionNamed = (sections: readonly Section[], name: string): Section =>
  sectionWith(sections, name) ?? {
    id: `${NOT_MADE_YET}${nameKey(name)}`,
    name,
  }

const sectionsOf = (copy: Copy, held: HeldList): Section[] => {
  const { household_id } = held.list
  const isWithIt = (list_id: string) =>
    isIn(held, list_id) ||
    (household_id !== null &&
      copy.lists.some((one) => isIn(one, list_id) && one.list.household_id === household_id))

  return unsentIn(copy).reduce<Section[]>(
    (sections, { operation, input }) => {
      if (operation !== 'update_item' || input.section_name === undefined || !isWithIt(input.list_id)) {
        return sections
      }
      const named = sectionNamed(sections, input.section_name)

      return sections.includes(named) ? sections : [...sections, named]
    },
    sectionsHeld(copy, held),
  )
}

export const pickSection = (
  sections: readonly Section[],
  { id, name }: Section,
): { section_id: string } | { section_name: string } => {
  const known = sections.find((one) => one.id === id) ?? sectionNamed(sections, name)

  return isMade(known.id) ? { section_id: known.id } : { section_name: known.name }
}

const withSectionFound = (copy: Copy, waiting: Waiting): Waiting => {
  if (waiting.operation !== 'update_item' || waiting.input.section_name === undefined) return waiting
  const { section_name, ...input } = waiting.input
  const held = copy.lists.find((one) => isIn(one, input.list_id))
  const { id: section_id } = sectionNamed(held === undefined ? [] : sectionsHeld(copy, held), section_name)

  return { ...waiting, input: { ...input, section_id } }
}

const doingsIn = (copy: Copy): Doing[] => {
  const { person, seen } = copy
  if (person === null) return []

  return unsentIn(copy).map((waiting, at) => ({
    waiting: withSectionFound(copy, waiting),
    made: { seq: seen + 1 + at, seen: waiting.seen, by: authorOf(person), at: waiting.made_at },
  }))
}

const isThere = ({ removed }: Pick<Thing, 'removed'>): boolean => removed === null

interface NamedThings {
  by_id: ReadonlyMap<string, Thing>
  by_name: ReadonlyMap<string, Thing>
}

const indexes = new WeakMap<readonly Thing[], NamedThings>()

const indexOf = (things: readonly Thing[]): NamedThings => {
  const known = indexes.get(things)
  if (known !== undefined) return known
  const there = things.filter(isThere).toSorted((one, other) => (one.id < other.id ? 1 : -1))
  const index = {
    by_id: new Map(there.flatMap((thing) => [thing.id, ...thing.also_ids].map((id) => [id, thing] as const))),
    by_name: new Map([
      ...there.flatMap((thing) => namesBeside(thing).map((name) => [nameKey(name), thing] as const)),
      ...there.map((thing) => [nameKey(thing.name), thing] as const),
    ]),
  }
  indexes.set(things, index)

  return index
}

export const thingFor = (
  things: readonly Thing[],
  { thing_id, name }: Pick<Item, 'thing_id' | 'name'>,
): Thing | undefined => {
  const { by_id, by_name } = indexOf(things)

  return (thing_id === null ? undefined : by_id.get(thing_id)) ?? by_name.get(nameKey(name))
}

type Items = Building<Item>

const linked = (item: Item, things: readonly Thing[]): Item =>
  item.thing_id === null ? { ...item, thing_id: thingFor(things, item)?.id ?? null } : item

const linkedAgain = (written: Parameters<typeof thingIdAfter>[0], things: readonly Thing[]): Item => {
  const { after } = written
  const named = thingFor(things, { thing_id: null, name: after.name })?.id ?? null
  const { thing_id } = after
  const known = thing_id === null ? undefined : things.find((one) => isThere(one) && hasId(one, thing_id))

  return { ...after, thing_id: thingIdAfter(written, { known, named }) }
}

const sectionBefore = (items: readonly Item[], name: string): string | null =>
  items.find((item) => item.section_id !== null && nameKey(item.name) === nameKey(name))?.section_id ?? null

const withNew = (
  building: Items,
  list_id: string,
  { waiting, made }: Doing,
  news: readonly NewItem[],
  things: readonly Thing[],
) =>
  news.reduce((so_far, wanted, at) => {
    const id = wanted.id ?? `${waiting.id}-${at}`
    const thing = thingFor(things, { thing_id: wanted.thing_id ?? null, name: wanted.name })
    const all = so_far.all.map((one) => linked(one, things))
    const item = mergeItem(all, made, {
      list_id,
      deed: {
        did: 'added',
        id,
        name: wanted.name,
        thing_id: thing?.id ?? wanted.thing_id ?? null,
        section_id: wanted.section_id ?? thing?.section_id ?? sectionBefore(so_far.all, wanted.name),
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

const withDeed = (building: Items, { made }: Doing, item: Item | undefined, deed: ItemDeed): Items => {
  if (item === undefined) return building
  const changed = mergeItem([item], made, { list_id: item.list_id, item_id: item.id, deed })

  return changed === null ? building : put(building, withTotals(changed, null))
}

const detailsIn = ({
  name,
  section_id,
  add_labels,
  remove_labels,
}: (Waiting & { operation: 'update_item' })['input']): ItemDeed => ({
  did: 'details',
  ...(name === undefined ? {} : { name }),
  ...(section_id === undefined ? {} : { section_id: section_id === '' ? null : section_id }),
  ...(add_labels === undefined ? {} : { add_labels }),
  ...(remove_labels === undefined ? {} : { remove_labels }),
})

const deedOn = (waiting: Waiting): { item_id: string | undefined; deed: ItemDeed } | undefined => {
  switch (waiting.operation) {
    case 'update_item':
      return { item_id: waiting.input.item_id, deed: detailsIn(waiting.input) }
    case 'set_item_amount': {
      const { item_id, amount, unit } = waiting.input

      return { item_id, deed: { did: 'amount', part_id: waiting.id, amount, unit } }
    }
    case 'tick_item':
      return { item_id: waiting.input.item_id, deed: { did: 'ticked' } }
    case 'untick_item':
      return { item_id: waiting.input.item_id, deed: { did: 'unticked' } }
    case 'put_off_item':
      return { item_id: waiting.input.item_id, deed: { did: 'put_off' } }
    case 'bring_back_item':
      return { item_id: waiting.input.item_id, deed: { did: 'brought_back' } }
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

const withCleared = (building: Items, doing: Doing, item_ids: readonly string[] | undefined): Items =>
  building.all
    .filter((item) => isTicked(item) && (item_ids?.some((id) => hasId(item, id)) ?? true))
    .reduce((so_far, item) => withDeed(so_far, doing, item, { did: 'cleared' }), building)

const withPutAway = (building: Items, doing: Doing, wanted: readonly PutAway[]): Items =>
  building.all
    .filter((item) => wanted.some(({ item_id }) => hasId(item, item_id)))
    .reduce((so_far, item) => withDeed(so_far, doing, item, { did: 'put_away' }), building)

const doneTo = (building: Items, list_id: string, doing: Doing, things: readonly Thing[]): Items => {
  const { waiting } = doing
  switch (waiting.operation) {
    case 'add_items':
      return waiting.input.list_id === list_id
        ? withNew(building, list_id, doing, waiting.input.items, things)
        : building
    case 'clear_ticked':
      return waiting.input.list_id === list_id
        ? withCleared(building, doing, waiting.input.item_ids)
        : building
    case 'put_away':
      return waiting.input.list_id === list_id ? withPutAway(building, doing, waiting.input.items) : building
    case 'delete_comment': {
      const { comment_id } = waiting.input
      const item = building.all.find(({ comments }) => comments.some(({ id }) => id === comment_id))

      return withDeed(building, doing, item, { did: 'comment_deleted', comment_id })
    }
    default: {
      const on = deedOn(waiting)
      const id = on?.item_id
      if (on === undefined || id === undefined) return building

      const before = building.all.find((item) => hasId(item, id))
      const after = withDeed(building, doing, before, on.deed)

      return before === undefined
        ? after
        : {
            ...after,
            all: after.all.map((one) =>
              one.id === before.id
                ? linkedAgain({ before, after: one, deed: on.deed, made: doing.made }, things)
                : one,
            ),
          }
    }
  }
}

export const isLeft = (item: Item): boolean => !isTicked(item) && !item.enough

const compareAdded = (one: Item, other: Item): number =>
  Date.parse(one.added_at) - Date.parse(other.added_at) || (one.id < other.id ? -1 : 1)

interface InList extends Items {
  held: HeldList
}

interface InPantry extends Building<Thing> {
  held: HeldPantry
}

interface Everywhere {
  lists: readonly InList[]
  pantries: readonly InPantry[]
}

const putAwayFrom = (pantry: InPantry, lists: readonly InList[], doing: Doing): Building<Thing> => {
  const { waiting, made } = doing
  const { household_id } = pantry.held
  if (waiting.operation !== 'put_away') return pantry
  const { list_id, items: wanted } = waiting.input
  const from = lists.find(({ held: { list } }) => list.id === list_id && list.household_id === household_id)

  return (from?.all ?? []).reduce<Building<Thing>>((so_far, item) => {
    const own = wanted.filter(({ item_id }) => hasId(item, item_id))

    return own.length === 0 || isPutAwayAlready(item, made)
      ? so_far
      : putInPantry(so_far, household_id, doing, item, own)
  }, pantry)
}

const pantryOf = (pantries: readonly InPantry[], { list }: HeldList): InPantry | undefined =>
  pantries.find(({ held: { household_id } }) => household_id === list.household_id)

const doneEverywhere = ({ lists, pantries }: Everywhere, doing: Doing): Everywhere => ({
  lists: lists.map((one) => ({
    ...one,
    ...doneTo(one, one.held.list.id, doing, pantryOf(pantries, one.held)?.all ?? []),
  })),
  pantries: pantries.map((one) => ({
    ...one,
    ...(doing.waiting.operation === 'put_away'
      ? putAwayFrom(one, lists, doing)
      : doneInPantry(one, one.held.household_id, doing)),
  })),
})

const nameOn = ({ lang = 'as_written' }: ListSummary, { name }: Item, thing: Thing | undefined): string =>
  thing === undefined || lang === 'as_written' ? name : nameIn(lang, thing, name)

const withHome = (item: Item, list: ListSummary, pantry: InPantry | undefined): Item => {
  if (pantry === undefined) return item
  const thing = thingFor(pantry.all, item)
  const counted = withTotals(item, { stock: thing?.stock ?? [], grams_per_dl: thing?.grams_per_dl ?? null })

  return { ...counted, name_here: nameOn(list, item, thing) }
}

const asShown = ({ name_here: _, ...item }: Item, name: string): Item => ({ ...item, name })

const shoppedAt = (copy: Copy, { shopped_at, id }: ListSummary): Pick<ListSummary, 'shopped_at'> => {
  const times = unsentIn(copy).flatMap(({ operation, input, made_at }) =>
    operation === 'start_shopping' && input.list_id === id ? [made_at] : [],
  )
  const latest = [...(shopped_at === undefined ? [] : [shopped_at]), ...times].toSorted().at(-1)

  return latest === undefined ? {} : { shopped_at: latest }
}

const showList = (copy: Copy, { held, all, unsent }: InList, pantries: readonly InPantry[]): ShownList => {
  const pantry = pantryOf(pantries, held)
  const isOther = (item: Item): boolean =>
    unsent.includes(item.id) || (pantry !== undefined && pantry.unsent.length > 0)
  const items = all
    .filter(({ removed }) => removed === null)
    .map((item) => (isOther(item) ? withHome(item, held.list, pantry) : item))
    .map((item) => asShown(item, nameHere(item)))
    .toSorted(compareAdded)

  return {
    list: {
      ...held.list,
      ...shoppedAt(copy, held.list),
      left: items.filter(isLeft).length,
      ticked: items.filter(isTicked).length,
    },
    sections: sectionsOf(copy, held),
    labels: labelsHeld(copy, held),
    items,
    unsent: new Set(unsent),
  }
}

const swedish = new Intl.Collator('sv')

const compareNamed = (one: Thing, other: Thing): number =>
  swedish.compare(nameKey(one.name), nameKey(other.name)) || (one.id < other.id ? -1 : 1)

const showPantry = ({ households }: Copy, { held: { household_id }, all, unsent }: InPantry): ShownPantry => {
  const household = households.find(({ id }) => id === household_id)

  return {
    household_id,
    places: household?.places ?? [],
    sections: household?.sections ?? [],
    things: all.filter(isThere).toSorted(compareNamed),
    unsent: new Set(unsent),
  }
}

export const shownIn = (copy: Copy): Shown => {
  const { lists, pantries } = doingsIn(copy).reduce<Everywhere>(doneEverywhere, {
    lists: copy.lists.map((held) => ({ held, all: held.items, unsent: [] })),
    pantries: copy.pantries.map((held) => ({ held, all: held.things, unsent: [] })),
  })

  return {
    lists: lists.map((one) => showList(copy, one, pantries)),
    pantries: pantries.map((one) => showPantry(copy, one)),
  }
}

export const isWaiting = (copy: Copy, ids: readonly string[]): boolean => {
  const { lists, pantries } = shownIn(copy)

  return [...lists, ...pantries].some(({ unsent }) => ids.some((id) => unsent.has(id)))
}

export const boughtBefore = ({ lists, pantries }: Copy, list_id: string): string[] => {
  const held = lists.find(({ list }) => list.id === list_id)
  if (held === undefined) return []
  const { list, items } = held
  const things = pantries.find(({ household_id }) => household_id === list.household_id)?.things
  const names = items
    .filter(({ removed }) => removed?.did === 'cleared' || removed?.did === 'put_away')
    .map((item) => (things === undefined ? nameHere(item) : nameOn(list, item, thingFor(things, item))))

  return [...new Map(names.map((name) => [nameKey(name), name])).values()]
}
