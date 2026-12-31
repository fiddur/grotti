import type { AtHome, Density } from '../amounts.ts'
import type { Comment, Deed, Item, ItemPart, Tick } from '../types.ts'
import type { Held, Made } from './held.ts'

import { addUp, whatToBuy } from '../amounts.ts'
import { nameKey } from '../names.ts'
import { isSamePerson } from '../people.ts'
import {
  compareTimes,
  hasId,
  inOrder,
  isTakenByOther,
  knows,
  mayWrite,
  removalOf,
  touchOf,
  winsOver,
  withKept,
  withoutText,
  withRemoval,
  withTouch,
} from './held.ts'

export interface AddedItem {
  did: 'added'
  id: string
  name: string
  thing_id: string | null
  section_id: string | null
  part: Pick<ItemPart, 'id' | 'amount' | 'unit' | 'label' | 'url'> & { kind: 'added' | 'recipe' | 'need' }
}

interface NextTimeDeed {
  did: 'put_off' | 'brought_back'
}

export type ItemDeed =
  | NextTimeDeed
  | { did: 'amount'; part_id: string; amount: number | null; unit: string | null }
  | {
      did: 'details'
      name?: string
      section_id?: string | null
      add_labels?: readonly string[]
      remove_labels?: readonly string[]
    }
  | { did: 'ticked' | 'unticked' | 'kept' | 'removed' | 'cleared' | 'put_away' }
  | { did: 'commented'; comment_id: string; text: string }
  | { did: 'comment_deleted'; comment_id: string }
  | { did: 'needs'; parts: ItemPart[]; drops: string[]; needs_more: boolean }
  | { did: 'not_needed' }

export type ItemWrite = { item_id?: never; deed: AddedItem } | { item_id: string; deed: ItemDeed }

export type ItemChange = ItemWrite & { list_id: string }

const LABEL = 'label:'

const labelField = (id: string): string => `${LABEL}${id}`

export const isLabelField = (field: string): boolean => field.startsWith(LABEL)

const withoutKnownTicks = (item: Item, made: Made & { did?: Deed }): Item => ({
  ...item,
  ticks: item.ticks.filter((tick) => !knows(made, tick)),
})

const withoutKnownNextTimes = (item: Item, made: Made & { did?: Deed }): Item => ({
  ...item,
  next_time: (item.next_time ?? []).filter((one) => !knows(made, one)),
})

const asLeftToGet = (item: Item, made: Made & { did?: Deed }): Item =>
  withoutKnownNextTimes(withoutKnownTicks(item, made), made)

const withTick = (ticks: readonly Tick[], made: Made): Tick[] =>
  inOrder(
    [
      ...ticks.filter(({ by }) => !isSamePerson(by, made.by)),
      { seq: made.seq, by: made.by, at: made.at },
    ].map((one) => ({ ...one, id: one.by.id })),
  ).map(({ id: _, ...one }) => one)

const tick = (item: Item, made: Made): Item => ({
  ...withoutKnownNextTimes(item, made),
  ticks: withTick(item.ticks, made),
})

const isTotal = ({ kind }: ItemPart): boolean => kind === 'total'

const setAmount = (item: Item, made: Made, { part_id, amount, unit }: ItemDeed & { did: 'amount' }): Item => {
  const total: ItemPart = {
    id: part_id,
    seq: made.seq,
    kind: 'total',
    by: made.by,
    at: made.at,
    amount,
    unit,
    label: null,
    url: null,
  }
  const others = item.parts
    .filter((part) => !isTotal(part) && !(part.kind === 'added' && knows(made, part)))
    .map((part) =>
      part.kind === 'recipe' && knows(made, part) ? { ...part, amount: null, unit: null } : part,
    )
  const earlier = item.parts.find(isTotal)
  const isLast =
    earlier === undefined ||
    winsOver(made, earlier, [amount, unit, part_id], [earlier.amount, earlier.unit, earlier.id])

  return { ...item, parts: inOrder([...others, isLast ? total : earlier]) }
}

const withoutNameHere = ({ name_here: _, ...item }: Item): Item => item

const mark = (item: Item, made: Made, id: string, isMarked: boolean): Item => {
  const { label_ids = [] } = item
  const field = labelField(id)
  if (!mayWrite(item, made, field, isMarked, label_ids.includes(id))) return item
  const others = label_ids.filter((one) => one !== id)

  return {
    ...item,
    label_ids: isMarked ? [...others, id].toSorted() : others,
    written: { ...item.written, [field]: made.at },
  }
}

const write = (item: Item, made: Made, deed: ItemDeed & { did: 'details' }): Item => {
  const { name, section_id, add_labels = [], remove_labels = [] } = deed
  const named =
    name !== undefined && mayWrite(item, made, 'name', name, item.name)
      ? { ...withoutNameHere(item), name, written: { ...item.written, name: made.at } }
      : item

  const placed =
    section_id !== undefined && mayWrite(item, made, 'section_id', section_id, item.section_id)
      ? { ...named, section_id, written: { ...named.written, section_id: made.at } }
      : named

  return [
    ...add_labels.map((id) => ({ id, on: true })),
    ...remove_labels.map((id) => ({ id, on: false })),
  ].reduce((one, { id, on }) => mark(one, made, id, on), placed)
}

export const withComment = (
  comments: readonly Comment[],
  made: Made,
  { comment_id, text }: { comment_id: string; text: string },
): Comment[] =>
  inOrder([
    ...comments.filter(({ id }) => id !== comment_id),
    { id: comment_id, seq: made.seq, by: made.by, at: made.at, text },
  ])

export const withoutComment = <One extends Held & { comments: Comment[] }>(held: One, id: string): One => {
  const comment = held.comments.find((one) => one.id === id)

  return comment === undefined
    ? held
    : withoutText({ ...held, comments: held.comments.filter((one) => one !== comment) }, comment.seq)
}

const keep = (item: Item, made: Made): Item => {
  const wasBought = item.removals.some(
    (removal) => (removal.did === 'cleared' || removal.did === 'put_away') && knows(made, removal),
  )

  return withKept(wasBought ? asLeftToGet(item, made) : item, made)
}

const changeNeeds = (item: Item, made: Made, deed: ItemDeed & { did: 'needs' }): Item => {
  const { did, parts, drops, needs_more } = deed
  const gone = new Set([...drops, ...parts.map(({ id }) => id)])
  const changed = { ...item, parts: inOrder([...item.parts.filter(({ id }) => !gone.has(id)), ...parts]) }

  return needs_more ? withTouch(asLeftToGet(changed, { ...made, did }), made, touchOf(made, did)) : changed
}

const isAboutNextTime = (deed: ItemDeed): deed is NextTimeDeed =>
  deed.did === 'put_off' || deed.did === 'brought_back'

const changeNextTime = (item: Item, made: Made, { did }: NextTimeDeed): Item =>
  did === 'put_off'
    ? { ...item, next_time: withTick(item.next_time ?? [], made) }
    : withoutKnownNextTimes(item, made)

const changeItem = (item: Item, made: Made, deed: ItemDeed): Item => {
  if (isAboutNextTime(deed)) return changeNextTime(item, made, deed)

  switch (deed.did) {
    case 'amount': {
      const { amount, unit } = deed

      return withTouch(setAmount(item, made, deed), made, touchOf(made, 'amount', { amount, unit }))
    }
    case 'details':
      return withTouch(write(item, made, deed), made, touchOf(made, 'details', { text: deed.name ?? null }))
    case 'ticked':
      return withTouch(tick(item, made), made, touchOf(made, 'ticked'))
    case 'unticked':
      return withTouch(withoutKnownTicks(item, made), made, touchOf(made, 'unticked'))
    case 'commented':
      return withTouch(
        { ...item, comments: withComment(item.comments, made, deed) },
        made,
        touchOf(made, 'commented', { text: deed.text }),
      )
    case 'comment_deleted':
      return withoutComment(item, deed.comment_id)
    case 'needs':
      return changeNeeds(item, made, deed)
    case 'kept':
      return keep(item, made)
    case 'not_needed':
      return withRemoval(item, removalOf(made, 'needs'))
    case 'removed':
    case 'cleared':
    case 'put_away':
      return withRemoval(item, removalOf(made, deed.did))
  }
}

const newItem = (list_id: string, made: Made, { id, name, thing_id, section_id }: AddedItem): Item => ({
  id,
  list_id,
  seq: made.seq,
  name,
  thing_id,
  section_id,
  label_ids: [],
  added_by: made.by,
  added_at: made.at,
  parts: [],
  total: [],
  bought: [],
  to_buy: [],
  enough: false,
  ticks: [],
  next_time: [],
  comments: [],
  kept: null,
  removed: null,
  also_ids: [],
  touches: [],
  removals: [],
  written: {},
})

const add = (item: Item, made: Made, { id, thing_id, section_id, part }: AddedItem): Item => {
  const did = part.kind === 'need' ? 'needs' : 'added'
  const isFirst = compareTimes(made.at, item.added_at) < 0
  const parts = inOrder([
    ...item.parts.filter((one) => one.id !== part.id),
    { ...part, seq: made.seq, by: made.by, at: made.at },
  ])
  const added = {
    ...asLeftToGet(item, { ...made, did }),
    parts,
    thing_id: item.thing_id ?? thing_id,
    section_id: item.written['section_id'] === undefined ? (item.section_id ?? section_id) : item.section_id,
    added_by: isFirst ? made.by : item.added_by,
    added_at: isFirst ? made.at : item.added_at,
    also_ids: hasId(item, id) ? item.also_ids : [...item.also_ids, id].toSorted(),
  }

  return withTouch(
    added,
    made,
    touchOf(made, did, { amount: part.amount, unit: part.unit, text: part.label }),
  )
}

const isSameThing = (item: Item, { thing_id }: AddedItem): boolean =>
  thing_id !== null && item.thing_id === thing_id

const hasSameName = (item: Item, { name, thing_id }: AddedItem): boolean =>
  (item.thing_id === null || thing_id === null) && nameKey(item.name) === nameKey(name)

const itemToAddTo = (all: readonly Item[], made: Made, deed: AddedItem): Item | undefined => {
  const items = all.toSorted(
    (one, other) => compareTimes(one.added_at, other.added_at) || (one.id < other.id ? -1 : 1),
  )
  const same = [
    ...items.filter((item) => isSameThing(item, deed)),
    ...items.filter((item) => hasSameName(item, deed)),
  ]

  return (
    items.find((item) => hasId(item, deed.id)) ??
    same.find(({ removed }) => removed === null) ??
    same.find((item) => isTakenByOther(item, made))
  )
}

export interface AtHomeForItem {
  stock: readonly AtHome[]
  grams_per_dl: Density
}

export const withTotals = (item: Item, home: AtHomeForItem | null): Item => {
  const isNeeded = item.parts.some(({ kind }) => kind === 'need') && !item.parts.some(isTotal)
  if (home === null && isNeeded) {
    const known = item.parts.flatMap(({ amount, unit }) => (amount === null ? [] : [{ amount, unit }]))

    return { ...item, total: addUp(known, null) }
  }

  return { ...item, ...whatToBuy({ ...item, ...(home ?? { stock: [], grams_per_dl: null }) }) }
}

export const mergeItem = (
  items: readonly Item[],
  made: Made,
  { list_id, item_id, deed }: ItemChange,
): Item | null => {
  if (deed.did === 'added') {
    const item = itemToAddTo(items, made, deed) ?? newItem(list_id, made, deed)

    return { ...add(item, made, deed), seq: made.seq }
  }

  const item = item_id === undefined ? undefined : items.find((one) => hasId(one, item_id))

  return item === undefined ? null : { ...changeItem(item, made, deed), seq: made.seq }
}

export const isPutAwayAlready = (
  { removals, removed, ticks }: Item,
  { at, seen }: Pick<Made, 'at' | 'seen'>,
): boolean =>
  removals
    .filter(({ did, seq }) => did === 'put_away' && (removed !== null || seq > seen))
    .some((removal) => {
      const [first = at, last = at] = [removal.at, at].toSorted(compareTimes)

      return !ticks.some((one) => compareTimes(one.at, first) > 0 && compareTimes(one.at, last) <= 0)
    })
