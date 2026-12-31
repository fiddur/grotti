import type {
  Change,
  Household,
  HouseholdSummary,
  Item,
  Label,
  ListSummary,
  Me,
  Notice,
  Pantry,
  Person,
  RefusalCode,
  Section,
  ShoppingList,
  SignInState,
  Thing,
} from '@grotti/shared'

import type { InputStep, Making, Waiting } from './waiting.ts'

import { asWrittenNow, changesSomething } from './waiting.ts'

export const SHAPE = 1

export interface Known {
  state: SignInState
  me: Me | null
  households: HouseholdSummary[]
}

export interface HeldList {
  list: ListSummary
  sections: Section[]
  labels?: Label[] | undefined
  items: Item[]
}

export interface HeldPantry {
  household_id: string
  things: Thing[]
}

export interface Copy {
  shape: number
  person: Person | null
  known: Known | null
  seen: number
  read_by: string | null
  read_at: string | null
  clock: number
  households: Household[]
  notices: Notice[]
  lists: HeldList[]
  pantries: HeldPantry[]
  waiting: Waiting[]
}

export const emptyCopy: Copy = {
  shape: SHAPE,
  person: null,
  known: null,
  seen: 0,
  read_by: null,
  read_at: null,
  clock: 0,
  households: [],
  notices: [],
  lists: [],
  pantries: [],
  waiting: [],
}

export const opened = (saved: Partial<Copy>, version: string, steps?: readonly InputStep[]): Copy => {
  const { person = null, clock = 0, seen = 0, waiting = [] } = saved
  const usable = saved.shape === SHAPE ? { ...emptyCopy, ...saved } : { ...emptyCopy, person, clock, seen }

  return {
    ...usable,
    waiting: waiting.every((one) => one.version === version)
      ? waiting
      : waiting.map((one) => asWrittenNow(one, version, steps)),
  }
}

export const isUnsent = ({ refused }: Waiting): boolean => refused === null

export const unsentIn = ({ waiting }: Copy): Waiting[] => waiting.filter(isUnsent)

export const unsentChangesIn = (copy: Copy): Waiting[] => unsentIn(copy).filter(changesSomething)

export const refusedIn = ({ waiting }: Copy): Waiting[] => waiting.filter((one) => !isUnsent(one))

export const withKnown = (copy: Copy, known: Known): Copy => {
  const { me } = known
  if (me === null) {
    return unsentIn(copy).length === 0
      ? { ...emptyCopy, clock: copy.clock, known }
      : { ...copy, known, notices: [] }
  }
  const person = { id: me.id, name: me.name }

  return copy.person !== null && copy.person.id !== me.id
    ? { ...emptyCopy, clock: copy.clock, known, person }
    : { ...copy, known, person }
}

export const cleared = ({ clock, known }: Copy): Copy => ({
  ...emptyCopy,
  clock,
  known: known === null ? null : { state: { ...known.state, signed_in: false }, me: null, households: [] },
})

export interface Stamp {
  id: string
  at: number
  version: string
}

const A_LITTLE = 10 * 1000

const afterWhatIsShown = (
  { lists, pantries, waiting }: Copy,
  { input }: Making,
  asked_at: number,
  earlier: Copy['waiting'],
): number => {
  const soon = (one: number) => one < asked_at + A_LITTLE
  const at = earlier
    .map(({ made_at }) => Date.parse(made_at))
    .filter((one) => one >= asked_at && soon(one))
    .reduce((latest, one) => Math.max(latest, one + 1), asked_at)
  const list_id = 'list_id' in input ? input.list_id : undefined
  const about = lists.filter(({ list }) => list_id === undefined || list.id === list_id)
  const items = about.flatMap((held) => held.items)
  const shown = [
    ...about.flatMap(({ list: { shopped_at } }) => (shopped_at === undefined ? [] : [shopped_at])),
    ...items.flatMap(({ next_time = [] }) => next_time.map((one) => one.at)),
    ...[...items, ...pantries.flatMap(({ things }) => things)].flatMap(({ touches }) =>
      touches.map((one) => one.at),
    ),
    ...waiting.map((one) => one.made_at),
  ]

  return shown
    .map((one) => Date.parse(one))
    .filter((one) => one > at && soon(one))
    .reduce((latest, one) => Math.max(latest, one + 1), at)
}

export const withWaiting = (
  copy: Copy,
  { id, at, version }: Stamp,
  made: Making,
  earlier: Copy['waiting'],
): Copy => ({
  ...copy,
  waiting: [
    ...copy.waiting,
    {
      ...made,
      id,
      made_at: new Date(afterWhatIsShown(copy, made, at + copy.clock, earlier)).toISOString(),
      seen: copy.seen,
      version,
      refused: null,
    },
  ],
})

export const withoutWaiting = (copy: Copy, ids: readonly string[]): Copy => ({
  ...copy,
  waiting: copy.waiting.filter(({ id }) => !ids.includes(id)),
})

export const withRefused = (copy: Copy, id: string, refused: RefusalCode): Copy => ({
  ...copy,
  waiting: copy.waiting.map((one) => (one.id === id ? { ...one, refused } : one)),
})

const withLatest = <One extends Pick<Item | Thing, 'id' | 'seq' | 'also_ids'>>(
  all: readonly One[],
  one: One,
): One[] => {
  const at = all.findIndex(({ id }) => id === one.id)
  if (at === -1) return [...all.filter(({ id }) => !one.also_ids.includes(id)), one]
  if ((all[at]?.seq ?? 0) > one.seq) return [...all]

  return all.with(at, one).filter(({ id }) => !one.also_ids.includes(id))
}

const changeList = (copy: Copy, id: string | null, change: (held: HeldList) => HeldList): Copy => {
  const at = copy.lists.findIndex(({ list }) => list.id === id)
  const held = copy.lists[at]

  return held === undefined ? copy : { ...copy, lists: copy.lists.with(at, change(held)) }
}

const withThing = (copy: Copy, thing: Thing): Copy => ({
  ...copy,
  pantries: copy.pantries.map((held) =>
    held.household_id === thing.household_id ? { ...held, things: withLatest(held.things, thing) } : held,
  ),
})

const latestIn = (item: Item, seen: number): Pick<ListSummary, 'latest'> | undefined => {
  const done = [...item.touches, ...item.removals]
    .filter(({ seq }) => seq > seen)
    .toSorted((one, other) => one.seq - other.seq)
    .at(-1)

  return done === undefined
    ? undefined
    : { latest: { by: done.by, at: done.at, did: done.did, name: item.name } }
}

const withoutId = <One extends { id: string }>(all: readonly One[], id: string): One[] =>
  all.filter((one) => one.id !== id)

const replaced = <One extends { id: string }>(all: readonly One[], one: One): One[] => {
  const at = all.findIndex(({ id }) => id === one.id)

  return at === -1 ? [...all, one] : all.with(at, one)
}

export const withChange = (copy: Copy, change: Change): Copy => {
  const { kind, id, item, thing, list, household, notice } = change
  switch (kind) {
    case 'item':
      return item === null
        ? copy
        : changeList(copy, item.list_id, (held) => ({
            ...held,
            list: { ...held.list, ...latestIn(item, copy.seen) },
            items: withLatest(held.items, item),
          }))
    case 'thing':
      return thing === null ? copy : withThing(copy, thing)
    case 'list':
      return list === null
        ? copy
        : changeList(copy, id, (held) => (held.list.seq > list.seq ? held : { ...held, list }))
    case 'list_gone':
      return { ...copy, lists: copy.lists.filter((held) => held.list.id !== id) }
    case 'household':
      return household === null ? copy : { ...copy, households: replaced(copy.households, household) }
    case 'household_gone':
      return {
        ...copy,
        households: withoutId(copy.households, id),
        pantries: copy.pantries.filter(({ household_id }) => household_id !== id),
      }
    case 'notice':
      return {
        ...copy,
        notices:
          notice === null
            ? withoutId(copy.notices, id)
            : replaced(copy.notices, notice).toSorted((one, other) => (one.at < other.at ? 1 : -1)),
      }
    default:
      return copy
  }
}

export const withList = (copy: Copy, { list, sections, labels, items, seen }: ShoppingList): Copy => {
  const at = copy.lists.findIndex((held) => held.list.id === list.id)
  const later = (copy.lists[at]?.items ?? []).filter(({ seq }) => seq > seen)
  const read = { list, sections, labels, items: later.reduce(withLatest, items) }

  return { ...copy, lists: at === -1 ? [...copy.lists, read] : copy.lists.with(at, read) }
}

export interface ReadHousehold {
  household: Household
  pantry: Pantry
}

export const withHousehold = (copy: Copy, { household, pantry }: ReadHousehold): Copy => {
  const { household_id, things, seen } = pantry
  const at = copy.pantries.findIndex((held) => held.household_id === household_id)
  const later = (copy.pantries[at]?.things ?? []).filter(({ seq }) => seq > seen)
  const read = { household_id, things: later.reduce(withLatest, things) }

  return {
    ...copy,
    households: replaced(copy.households, household),
    pantries: at === -1 ? [...copy.pantries, read] : copy.pantries.with(at, read),
  }
}

export interface Everything {
  seen: number
  lists: ShoppingList[]
  households: ReadHousehold[]
  notices: Notice[]
}

export const withEverything = (
  copy: Copy,
  build: string,
  { seen, lists, households, notices }: Everything,
): Copy => ({
  ...copy,
  seen,
  read_by: build,
  households: households.map(({ household }) => household),
  pantries: households.map(({ pantry: { household_id, things } }) => ({ household_id, things })),
  notices,
  lists: lists.map(({ list, sections, labels, items }) => ({ list, sections, labels, items })),
  waiting: seen < copy.seen ? copy.waiting.map((one) => ({ ...one, seen: 0 })) : copy.waiting,
})
