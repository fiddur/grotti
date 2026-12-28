import type { Item, ItemPart, ItemWrite, Made, Removal, Stock, Thing, ThingDeed, Tick } from '@grotti/shared'

import {
  compareTimes,
  emptyStock,
  hasId,
  mergeItem,
  mergeThing,
  nameKey,
  touchOf,
  withLevels,
  withNames,
  withRemovals,
  withTotals,
} from '@grotti/shared'
import { and, asc, eq, gt } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Sides } from './joining.ts'

import { joinedItems, joinedThings } from '../db/schema.ts'
import { lastSeq } from './changes.ts'
import { homeOf } from './items.ts'
import { isGone, onListOfBoth, stockOfBoth } from './joining.ts'
import { isMore } from './placing.ts'
import { readThings, thingIdOf } from './things.ts'

type Row = Item | Thing

interface Joined<One> extends Sides<One> {
  seq: number
}

type Onto<One> = (now: One, usual: One) => One

type Side = keyof Sides<Row>

interface Deeds<One> {
  merge: (one: One) => One
  onto: (before: Sides<One>, after: Sides<One>, changed: Side) => Onto<One>
}

const names = ['one', 'other'] as const

const besides = { one: 'other', other: 'one' } as const

const passOn = <One extends Row>(
  deeds: Deeds<One>,
  joins: readonly Joined<One>[],
  id: string,
  onto: Onto<One>,
): { joins: Joined<One>[]; onto: Onto<One> } => {
  const [first, ...rest] = joins
  if (first === undefined) return { joins: [], onto }
  const name = names.find((side) => first[side].id === id)
  if (name === undefined) {
    const next = passOn(deeds, rest, id, onto)

    return { ...next, joins: [first, ...next.joins] }
  }

  const after = { ...first, [name]: onto(first[name], deeds.merge(first[name])) }
  const next = passOn(deeds, rest, first.one.id, deeds.onto(first, after, name))

  return { ...next, joins: [after, ...next.joins] }
}

interface Half<One> {
  from: number
  row: One
}

const halvesOf = <One extends Row>(joins: readonly Joined<One>[]): Half<One>[] =>
  joins.flatMap((joined, from) =>
    names
      .map((name) => joined[name])
      .filter(({ id }) => !joins.slice(0, from).some(({ one }) => one.id === id))
      .map((row) => ({ from, row })),
  )

const hasName = (row: Row, name: string): boolean =>
  [row.name, ...('other_names' in row ? row.other_names : [])].some((one) => nameKey(one) === nameKey(name))

const halfFor = <One extends Row>(
  joins: readonly Joined<One>[],
  now: One,
  { id, name }: { id: string; name: string | undefined },
): Half<One> | undefined => {
  const halves = halvesOf(joins)
  const own = halves.find(({ row }) => hasId(row, id))
  if (own !== undefined || name === undefined) return own

  return halves.find(({ row }) => hasName(row, name)) ?? halves.find(({ row }) => row.id === now.id)
}

const withoutTexts = <One extends Row>(row: One): One => ({
  ...row,
  comments: [],
  touches: row.touches.map((touch) => ({ ...touch, text: null })),
})

const thingsToKeep = ({ one, other }: Sides<Thing>): Sides<Thing> => ({
  one: withoutTexts(one),
  other: withoutTexts(other),
})

const withoutLinks = (item: Item): Item => ({
  ...item,
  parts: item.parts.map((part) => ({ ...part, url: null })),
})

const itemsToKeep = ({ one, other }: Sides<Item>): Sides<Item> => ({
  one: withoutTexts(withoutLinks(one)),
  other: withoutTexts(withoutLinks(other)),
})

const isGoneFromBoth = ({ one, other }: Sides<Row>): boolean => isGone(one) && isGone(other)

type ItemDid = ItemWrite['deed']

const takesOff = ({ did }: ItemDid | ThingDeed): boolean =>
  did === 'removed' || did === 'cleared' || did === 'put_away'

const isTakenIn = ({ removals }: Row, { seq }: Made): boolean =>
  !removals.some((removal) => removal.seq === seq)

const withoutTouchesOf = <One extends Row>(row: One, half: One): One => {
  const theirs = new Set(half.touches.map(({ seq }) => seq))

  return { ...row, touches: row.touches.filter(({ seq }) => !theirs.has(seq)) }
}

const stillOn = (now: Item, { one, other }: Sides<Item>): Pick<Item, 'parts' | 'ticks'> => ({
  parts: [...one.parts, ...other.parts].filter(({ id }) => now.parts.some((part) => part.id === id)),
  ticks: [...one.ticks, ...other.ticks].filter(({ seq }) => now.ticks.some((tick) => tick.seq === seq)),
})

const isSamePart = (one: ItemPart, other: ItemPart): boolean =>
  one.kind === other.kind && one.amount === other.amount && one.unit === other.unit

const partsOnto = (
  before: readonly ItemPart[],
  after: readonly ItemPart[],
  now: readonly ItemPart[],
  written: Pick<Made, 'at'> | null,
): ItemPart[] => {
  const was = new Map(before.map((part) => [part.id, part]))
  const is = new Map(after.map((part) => [part.id, part]))
  const left = now.flatMap((part) => {
    const [earlier, later] = [was.get(part.id), is.get(part.id)]
    if (earlier === undefined || part.kind === 'need') return [part]
    if (later === undefined) return []

    return [isSamePart(earlier, later) ? part : later]
  })
  const whole = left.find(({ kind }) => kind === 'total')
  const isWrittenOver =
    written !== null && whole !== undefined && !was.has(whole.id) && compareTimes(whole.at, written.at) >= 0
  const added = after.filter(
    ({ id, kind }) => !was.has(id) && kind !== 'need' && !left.some((part) => part.id === id),
  )
  if (isWrittenOver) return left

  return [
    ...left,
    ...added.map((part) =>
      whole !== undefined && part.kind === 'total' ? { ...part, kind: 'added' as const } : part,
    ),
  ]
}

const ticksOnto = (
  before: readonly Tick[],
  after: readonly Tick[],
  now: readonly Tick[],
  usual: readonly Tick[],
): Tick[] => {
  const isIn = (ticks: readonly Tick[], { seq }: Tick): boolean => ticks.some((tick) => tick.seq === seq)
  const added = after.filter((tick) => !isIn(before, tick))
  const left = now.filter(
    (tick) => isIn(isIn(before, tick) ? after : usual, tick) && !added.some(({ by }) => by.id === tick.by.id),
  )

  return [...left, ...added]
}

const isWhole = ({ did }: Removal): boolean => did !== 'used_up'

const marksOf = (half: Row): Removal[] => (isGone(half) ? [] : half.removals.filter(isWhole))

const removalsOnto = (
  before: Sides<Row>,
  after: Sides<Row>,
  changed: Side,
  [now, usual]: readonly [Row, Row],
): Removal[] => {
  const isIn = (removals: readonly Removal[], { seq }: Removal): boolean =>
    removals.some((removal) => removal.seq === seq)
  const [was, is, beside] = [before[changed], after[changed], after[besides[changed]]]
  const isAboutHalf = (removal: Removal): boolean =>
    isWhole(removal) && [was, is, beside].some(({ removals }) => isIn(removals, removal))
  const isBack = isGone(was)

  return [
    ...usual.removals.filter((removal) => !isAboutHalf(removal)),
    ...marksOf(beside).filter((removal) => isIn(now.removals, removal)),
    ...marksOf(is).filter((removal) => isBack || isIn(now.removals, removal) || !isIn(was.removals, removal)),
  ]
}

const itemDeeds = (made: Made, deed: ItemDid, countHome: (item: Item) => Item): Deeds<Item> => {
  const merge = (item: Item): Item => {
    const { id, list_id } = item
    const merged =
      deed.did === 'added'
        ? mergeItem(
            [hasId(item, deed.id) ? item : { ...item, also_ids: [...item.also_ids, deed.id].toSorted() }],
            made,
            { list_id, deed },
          )
        : mergeItem([item], made, { list_id, item_id: id, deed })

    return countHome(merged ?? item)
  }

  return {
    merge,
    onto: (before, after, changed) => (now, merged) => {
      const [side, beside] = [after[changed], after[besides[changed]]]
      const [wereGone, areGone] = [isGoneFromBoth(before), isGoneFromBoth(after)]
      const usual = areGone && !wereGone ? merge(withoutTouchesOf(now, beside)) : merged
      const was = wereGone && !areGone ? stillOn(now, before) : onListOfBoth(before)
      const is = areGone ? was : onListOfBoth(after)
      const isHalf = takesOff(deed) && (isTakenIn(side, made) || (isGone(side) && !areGone))
      const parts = deed.did === 'added' ? usual.parts : now.parts
      const ticks = isHalf || deed.did === 'ticked' ? now.ticks : usual.ticks

      const told = {
        ...(isHalf ? now : usual),
        seq: made.seq,
        parts: partsOnto(was.parts, is.parts, parts, deed.did === 'amount' ? made : null),
        ticks: ticksOnto(was.ticks, is.ticks, now.ticks, ticks),
      }

      return areGone ? told : withRemovals(told, removalsOnto(before, after, changed, [now, told]))
    },
  }
}

const stockIn = (stock: readonly Stock[], place_id: string | null): Stock =>
  stock.find((one) => one.place_id === place_id) ?? emptyStock(place_id)

const countOf = ({ counted_level, counted_amount, counted_unit, counted_by, counted_at }: Stock): string =>
  JSON.stringify([counted_level, counted_amount, counted_unit, counted_by?.id, counted_at])

const isSameStock = (one: Stock, other: Stock): boolean =>
  countOf(one) === countOf(other) &&
  one.spot === other.spot &&
  JSON.stringify(one.added.map(({ id, amount, unit }) => [id, amount, unit])) ===
    JSON.stringify(other.added.map(({ id, amount, unit }) => [id, amount, unit]))

const isCountedSince = (before: Stock, now: Stock): boolean =>
  countOf(before) !== countOf(now) || now.used_up !== null

type Where = Pick<Stock, 'spot' | 'spot_at'>

const whenCountedSince = (deed: ThingDeed, now: Stock, usual: Stock, where: Where): Stock => {
  if (deed.did === 'moved' && deed.amount === null) return now

  return { ...(deed.did === 'counted' && now.level !== 'out' ? now : usual), ...where }
}

const stockOnto = (
  { was, is }: { was: readonly Stock[]; is: readonly Stock[] },
  now: Thing,
  usual: Thing,
  deed: ThingDeed,
): Stock[] =>
  [...new Set([...now.stock, ...is].map(({ place_id }) => place_id))].flatMap((place_id) => {
    const [before, after, current] = [was, is, now.stock].map((all) => stockIn(all, place_id))
    if (before === undefined || after === undefined || current === undefined) return []
    const whole = stockIn(usual.stock, place_id)
    const isLeft = is.some((one) => one.place_id === place_id)
    const { spot, spot_at } = isLeft && current.spot === before.spot ? after : whole
    if (isCountedSince(before, current)) return [whenCountedSince(deed, current, whole, { spot, spot_at })]
    if (isSameStock(before, after)) return [{ ...current, spot, spot_at }]
    const since = current.added.filter(({ id }) => !before.added.some((one) => one.id === id))

    return isLeft || since.length > 0 ? [{ ...after, spot, spot_at, added: [...after.added, ...since] }] : []
  })

const isStillAsJoined = (was: readonly Stock[], now: Thing, place_id: string | null): boolean =>
  !isCountedSince(stockIn(was, place_id), stockIn(now.stock, place_id))

const stockLastThere = ({ one, other }: Sides<Thing>): Stock[] => {
  const isOneLast = (one.removed?.seq ?? 0) > (other.removed?.seq ?? 0)

  return stockOfBoth({
    one: isOneLast ? { ...one, removed: null } : one,
    other: isOneLast ? other : { ...other, removed: null },
  })
}

const thingDeeds = (made: Made, deed: ThingDeed): Deeds<Thing> => {
  const merge = (thing: Thing): Thing => mergeThing(thing, made, deed)

  return {
    merge: (half) => {
      const merged = merge(half)
      const isAnew = deed.did === 'put_away' && isGone(half) && !isGone(merged) && merged.kept === null

      return isAnew ? merge({ ...half, stock: [] }) : merged
    },
    onto: (before, after, changed) => (now, merged) => {
      const [side, beside] = [after[changed], after[besides[changed]]]
      const [wereGone, areGone] = [isGoneFromBoth(before), isGoneFromBoth(after)]
      const usual = areGone && !wereGone ? merge(withoutTouchesOf(now, beside)) : merged
      const was = wereGone && !areGone ? stockLastThere(before) : stockOfBoth(before)
      const is = areGone ? was : stockOfBoth(after)
      const isHalf =
        deed.did === 'used_up'
          ? isStillAsJoined(was, now, deed.place_id) &&
            (isTakenIn(side, made) || stockIn(side.stock, deed.place_id).level === 'out')
          : deed.did === 'removed' && (isTakenIn(side, made) || (isGone(side) && !areGone))
      const told = isHalf ? now : usual
      const changedThing = {
        ...told,
        seq: made.seq,
        other_names: deed.did === 'details' ? withNames(now, told.other_names) : told.other_names,
        stock: stockOnto({ was, is }, now, usual, deed),
      }

      return withLevels(
        areGone
          ? changedThing
          : withRemovals(changedThing, removalsOnto(before, after, changed, [now, told])),
      )
    },
  }
}

const itemJoins = (db: Database, item_id: string, seen: number): Joined<Item>[] =>
  db
    .select()
    .from(joinedItems)
    .where(and(eq(joinedItems.item_id, item_id), gt(joinedItems.seq, seen)))
    .orderBy(asc(joinedItems.seq))
    .all()

const thingJoins = (db: Database, thing_id: string, seen: number): Joined<Thing>[] =>
  db
    .select()
    .from(joinedThings)
    .where(and(eq(joinedThings.thing_id, thing_id), gt(joinedThings.seq, seen)))
    .orderBy(asc(joinedThings.seq))
    .all()

export const noteJoinedItems = (db: Database, { seq }: Made, one: Item, other: Item): void => {
  db.insert(joinedItems)
    .values({ seq, item_id: one.id, ...itemsToKeep({ one, other }) })
    .run()
  db.update(joinedItems).set({ item_id: one.id }).where(eq(joinedItems.item_id, other.id)).run()
}

export const noteJoinedThings = (db: Database, { seq }: Made, one: Thing, other: Thing): void => {
  db.insert(joinedThings)
    .values({ seq, thing_id: one.id, ...thingsToKeep({ one, other }) })
    .run()
  db.update(joinedThings).set({ thing_id: one.id }).where(eq(joinedThings.thing_id, other.id)).run()
}

export const joinsSeen = (db: Database, { made }: SignedInCall): number => {
  const last = lastSeq(db)
  const seen = made.joins_seen ?? (made.seen === 'everything' ? last : made.seen)

  return seen > last ? 0 : seen
}

const halfNow = (now: Item, half: Item): Item => ({
  ...half,
  parts: now.parts.filter(({ id }) => half.parts.some((part) => part.id === id)),
})

export const halvesSeen = (db: Database, item: Item, seen: number): Item[] => {
  const halves = halvesOf(itemJoins(db, item.id, seen)).map(({ row }) => row)

  return halves.length === 0
    ? [item]
    : halves.filter((half) => !isGone(half)).map((half) => halfNow(item, half))
}

export const halfSeen = (db: Database, item: Item, id: string, seen: number): Item => {
  const half = halvesOf(itemJoins(db, item.id, seen)).find(({ row }) => hasId(row, id))

  return half === undefined ? item : halfNow(item, half.row)
}

const withNeedsOf =
  (now: Item) =>
  (half: Item): Item => {
    const grown = half.parts.flatMap((part) => {
      const later = now.parts.find(({ id }) => id === part.id)

      return part.kind === 'need' && later !== undefined && isMore({ want: later, part }) ? [later] : []
    })
    const later = new Map(grown.map((part) => [part.id, part]))

    return {
      ...half,
      parts: half.parts.map((part) => later.get(part.id) ?? part),
      touches: [...half.touches, ...grown.map((part) => touchOf(part, 'needs'))],
    }
  }

export interface Taken {
  item: Item
  taken: Item | null
}

const isOfWhole = ({ did }: ItemDid): boolean => did === 'needs' || did === 'not_needed'

export const changeHalfOfItem = (
  db: Database,
  { now, usual, made, joins_seen }: { now: Item; usual: Item; made: Made; joins_seen: number },
  id: string,
  deed: ItemDid,
): Taken => {
  const withNeeds = withNeedsOf(now)
  const joins = (isOfWhole(deed) ? [] : itemJoins(db, now.id, joins_seen)).map((joined) => ({
    ...joined,
    one: withNeeds(joined.one),
    other: withNeeds(joined.other),
  }))
  const half = halfFor(joins, now, { id, name: deed.did === 'added' ? deed.name : undefined })
  if (half === undefined) return { item: usual, taken: isGone(usual) && !isGone(now) ? now : null }

  const countHome = (item: Item): Item =>
    withTotals(item, homeOf(readThings(db, item.thing_id === null ? [] : [thingIdOf(db, item.thing_id)])[0]))
  const { from, row } = half
  const passed = passOn(itemDeeds(made, deed, countHome), joins.slice(from), row.id, (_, merged) => merged)
  for (const { seq, ...sides } of passed.joins) {
    db.update(joinedItems).set(itemsToKeep(sides)).where(eq(joinedItems.seq, seq)).run()
  }
  const item = passed.onto(now, usual)
  if (isGone(now) || isGone(item)) return { item, taken: isGone(now) ? null : now }

  const changed = halvesOf(passed.joins).find((one) => one.row.id === row.id)?.row
  const isTaken = changed !== undefined && isGone(changed) && !isGone(row) && isTakenIn(item, made)

  return { item, taken: isTaken ? { ...halfNow(now, row), id: now.id, thing_id: now.thing_id } : null }
}

export const changeHalfOfThing = (
  db: Database,
  { now, made, joins_seen }: { now: Thing; made: Made; joins_seen: number },
  id: string,
  deed: ThingDeed,
): Thing => {
  const usual = mergeThing(now, made, deed)
  const joins = thingJoins(db, now.id, joins_seen)
  const half = halfFor(joins, now, { id, name: deed.did === 'added' ? deed.name : undefined })
  if (half === undefined) return usual

  const { from, row } = half
  const passed = passOn(thingDeeds(made, deed), joins.slice(from), row.id, (_, merged) => merged)
  for (const { seq, ...sides } of passed.joins) {
    db.update(joinedThings).set(thingsToKeep(sides)).where(eq(joinedThings.seq, seq)).run()
  }

  return passed.onto(now, usual)
}

export const forgetPlaceInHalves = (db: Database, thing_id: string, place_id: string): void => {
  const without = (thing: Thing): Thing => ({
    ...thing,
    stock: thing.stock.filter((stock) => stock.place_id !== place_id),
  })
  for (const { seq, one, other } of thingJoins(db, thing_id, 0)) {
    db.update(joinedThings)
      .set({ one: without(one), other: without(other) })
      .where(eq(joinedThings.seq, seq))
      .run()
  }
}
