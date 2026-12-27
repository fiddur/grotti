import type { AtHome, Density } from '../amounts.ts'
import type { Comment, Item, ItemPart } from '../types.ts'
import type { Made } from './held.ts'

import { addUp, whatToBuy } from '../amounts.ts'
import { nameKey } from '../names.ts'
import {
  compareTimes,
  inOrder,
  knows,
  mayWrite,
  removalOf,
  touchOf,
  winsOver,
  withKept,
  withRemoval,
  withTouch,
} from './held.ts'

export interface AddedItem {
  did: 'added'
  id: string
  name: string
  thing_id: string | null
  section_id: string | null
  part: Pick<ItemPart, 'id' | 'amount' | 'unit' | 'label' | 'url'> & { kind: 'added' | 'recipe' }
}

export type ItemDeed =
  | { did: 'amount'; part_id: string; amount: number | null; unit: string | null }
  | { did: 'details'; name?: string; section_id?: string | null }
  | { did: 'ticked' | 'unticked' | 'kept' | 'removed' | 'cleared' | 'put_away' }
  | { did: 'commented'; comment_id: string; text: string }
  | { did: 'comment_deleted'; comment_id: string }
  | { did: 'needs'; parts: ItemPart[]; drops: string[] }

export type ItemWrite = { item_id?: never; deed: AddedItem } | { item_id: string; deed: ItemDeed }

export type ItemChange = ItemWrite & { list_id: string }

const withoutKnownTicks = (item: Item, made: Made): Item => ({
  ...item,
  ticks: item.ticks.filter((tick) => !knows(made, tick)),
})

const tick = (item: Item, made: Made): Item => ({
  ...item,
  ticks: inOrder(
    [...item.ticks.filter(({ by }) => by.id !== made.by.id), { seq: made.seq, by: made.by, at: made.at }].map(
      (one) => ({ ...one, id: one.by.id }),
    ),
  ).map(({ id: _, ...one }) => one),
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
  const isLast = earlier === undefined || winsOver(made, earlier, part_id, earlier.id)

  return { ...item, parts: inOrder([...others, isLast ? total : earlier]) }
}

const write = (item: Item, made: Made, { name, section_id }: ItemDeed & { did: 'details' }): Item => {
  const named =
    name !== undefined && mayWrite(item, made, 'name', name, item.name)
      ? { ...item, name, written: { ...item.written, name: made.at } }
      : item

  return section_id !== undefined && mayWrite(item, made, 'section_id', section_id, item.section_id)
    ? { ...named, section_id, written: { ...named.written, section_id: made.at } }
    : named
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

const keep = (item: Item, made: Made): Item => {
  const wasBought = item.removals.some(
    (removal) => (removal.did === 'cleared' || removal.did === 'put_away') && knows(made, removal),
  )

  return withKept(wasBought ? withoutKnownTicks(item, made) : item, made)
}

const changeItem = (item: Item, made: Made, deed: ItemDeed): Item => {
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
      return { ...item, comments: item.comments.filter(({ id }) => id !== deed.comment_id) }
    case 'needs': {
      const gone = new Set([...deed.drops, ...deed.parts.map(({ id }) => id)])
      const parts = inOrder([...item.parts.filter(({ id }) => !gone.has(id)), ...deed.parts])

      return withTouch({ ...item, parts }, made, touchOf(made, 'needs'))
    }
    case 'kept':
      return keep(item, made)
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
  added_by: made.by,
  added_at: made.at,
  parts: [],
  total: [],
  bought: [],
  to_buy: [],
  enough: false,
  ticks: [],
  comments: [],
  kept: null,
  removed: null,
  also_ids: [],
  touches: [],
  removals: [],
  written: {},
})

const add = (item: Item, made: Made, { id, thing_id, section_id, part }: AddedItem): Item => {
  const isFirst = compareTimes(made.at, item.added_at) < 0
  const parts = inOrder([
    ...item.parts.filter((one) => one.id !== part.id),
    { ...part, seq: made.seq, by: made.by, at: made.at },
  ])
  const added = {
    ...withoutKnownTicks(item, made),
    parts,
    thing_id: item.thing_id ?? thing_id,
    section_id: item.section_id ?? section_id,
    added_by: isFirst ? made.by : item.added_by,
    added_at: isFirst ? made.at : item.added_at,
    also_ids: hasId(item, id) ? item.also_ids : [...item.also_ids, id].toSorted(),
  }

  return withTouch(
    added,
    made,
    touchOf(made, 'added', { amount: part.amount, unit: part.unit, text: part.label }),
  )
}

const hasId = (item: Item, id: string): boolean => item.id === id || item.also_ids.includes(id)

const isSameThing = (item: Item, { name, thing_id }: AddedItem): boolean =>
  item.thing_id !== null && thing_id !== null
    ? item.thing_id === thing_id
    : nameKey(item.name) === nameKey(name)

const itemToAddTo = (items: readonly Item[], made: Made, deed: AddedItem): Item | undefined => {
  const same = items.filter((item) => isSameThing(item, deed))

  return (
    items.find((item) => hasId(item, deed.id)) ??
    same.find(({ removed }) => removed === null) ??
    same.find(({ removed }) => removed !== null && !knows(made, removed))
  )
}

export interface AtHomeForItem {
  stock: readonly AtHome[]
  grams_per_dl: Density
}

export const withTotals = (item: Item, home: AtHomeForItem | null): Item => {
  const hasNeeds = item.parts.some(({ kind }) => kind === 'need')
  if (home === null && hasNeeds) {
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
