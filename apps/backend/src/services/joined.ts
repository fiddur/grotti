import type { Item, ItemPart, ItemWrite, Made, Removal, Stock, Thing, ThingDeed, Tick } from '@grotti/shared'

import {
  compareTimes,
  emptyStock,
  goneSince,
  hasId,
  isInForce,
  isSameName,
  isTakenByOther,
  knows,
  mergeItem,
  mergeThing,
  namesBeside,
  usedUpIn,
  withLevels,
  withNames,
  withRemovals,
  withTotals,
} from '@grotti/shared'
import { and, asc, eq, gt, or, sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { OnList, Sides } from './joining.ts'

import { joinedItems, joinedThings } from '../db/schema.ts'
import { lastSeq } from './changes.ts'
import { boughtForNeedsOf, homeOf } from './items.ts'
import { isGone, nextTimesOf, onListOfBoth, stockOfBoth, withoutUsedUp } from './joining.ts'
import { needAgain } from './need-again.ts'
import { isLasting, isMore } from './placing.ts'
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
  [row.name, ...('other_names' in row ? namesBeside(row) : [])].some((one) => isSameName(one, name))

const halfOwning = <One extends Row>(halves: readonly Half<One>[], name: string): Half<One> | undefined =>
  halves.find(({ row }) => isSameName(row.name, name))

const halfFor = <One extends Row>(
  joins: readonly Joined<One>[],
  now: One,
  { id, name }: { id: string; name: string | undefined },
): Half<One> | undefined => {
  const halves = halvesOf(joins)
  const own = halves.find(({ row }) => hasId(row, id))
  if (own !== undefined || name === undefined) return own

  return (
    halfOwning(halves, name) ??
    halves.find(({ row }) => hasName(row, name)) ??
    halves.find(({ row }) => row.id === now.id)
  )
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

const lastThere = ({ one, other }: Sides<Row>): Side => (goneSince(one) > goneSince(other) ? 'one' : 'other')

type ItemDid = ItemWrite['deed']

const isKnownGone = (half: Row, made: Made): boolean => isGone(half) && !isTakenByOther(half, made)

const takesOff = ({ did }: ItemDid | ThingDeed): boolean =>
  did === 'removed' || did === 'cleared' || did === 'put_away'

const isTakenIn = ({ removals }: Row, { seq }: Made): boolean =>
  !removals.some((removal) => removal.seq === seq)

const isAddedAgain = (half: Row, made: Made, deed: ItemDid | ThingDeed): boolean =>
  deed.did === 'added' && !hasId(half, deed.id) && isKnownGone(half, made)

const touchesIn = ({ touches }: Row): Set<number> => new Set(touches.map(({ seq }) => seq))

const withTouches = <One extends Row>(row: One, touches: Row['touches']): One => {
  const own = touchesIn(row)

  return {
    ...row,
    touches: [...row.touches, ...touches.filter(({ seq }) => !own.has(seq))].toSorted(
      (one, other) => compareTimes(one.at, other.at) || one.seq - other.seq,
    ),
  }
}

const withTouchesOf = <One extends Row>(row: One, before: Sides<One>, after: Sides<One>): One => {
  const there = names.flatMap((name) => (isGone(after[name]) ? [] : after[name].touches))
  const isThere = new Set(there.map(({ seq }) => seq))
  const theirs = new Set(
    [before.one, before.other, after.one, after.other].flatMap((half) => [...touchesIn(half)]),
  )

  return withTouches(
    { ...row, touches: row.touches.filter(({ seq }) => isThere.has(seq) || !theirs.has(seq)) },
    there,
  )
}

const amongThose = (ticks: readonly Tick[], now: readonly Tick[]): Tick[] =>
  ticks.filter(({ seq }) => now.some((tick) => tick.seq === seq))

const stillOn = (now: Item, { one, other }: Sides<Item>): OnList => ({
  parts: [...one.parts, ...other.parts].filter(({ id }) => now.parts.some((part) => part.id === id)),
  ticks: amongThose([...one.ticks, ...other.ticks], now.ticks),
  next_time: amongThose([...nextTimesOf(one), ...nextTimesOf(other)], nextTimesOf(now)),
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

const allTicksOnto = (before: OnList, after: OnList, now: Item, usual: Item): Omit<OnList, 'parts'> => ({
  ticks: ticksOnto(before.ticks, after.ticks, now.ticks, usual.ticks),
  next_time: ticksOnto(before.next_time, after.next_time, nextTimesOf(now), nextTimesOf(usual)),
})

const isNeed = ({ kind }: ItemPart): boolean => kind === 'need'

const isWhole = ({ did }: Removal): boolean => did !== 'used_up'

const isIn = (removals: readonly Removal[], { seq }: Removal): boolean =>
  removals.some((removal) => removal.seq === seq)

const marksOf = (half: Row): Removal[] => (isGone(half) ? [] : half.removals.filter(isWhole))

const usedUpMarksOf = (half: Row): Removal[] =>
  isGone(half) ? [] : half.removals.filter((removal) => !isWhole(removal) && !isInForce(half, removal))

const removalsOnto = (
  before: Sides<Row>,
  after: Sides<Row>,
  changed: Side,
  [now, usual]: readonly [Row, Row],
): Removal[] => {
  const [was, is, beside] = [before[changed], after[changed], after[besides[changed]]]
  const isAboutHalf = (removal: Removal): boolean =>
    isWhole(removal) && [was, is, beside].some(({ removals }) => isIn(removals, removal))
  const [used_up_before, used_up] = [usedUpMarksOf(was), usedUpMarksOf(is)]
  const isOver = (removal: Removal): boolean =>
    !isWhole(removal) &&
    ([is, beside].some((half) => isGone(half) && isIn(half.removals, removal)) ||
      (isIn(used_up_before, removal) && !isIn(used_up, removal)))
  const isBack = isGone(was)

  return [
    ...usual.removals.filter((removal) => !isAboutHalf(removal) && !isOver(removal)),
    ...used_up.filter(
      (removal) => !isIn(usual.removals, removal) && (isBack || !isIn(used_up_before, removal)),
    ),
    ...marksOf(beside).filter((removal) => isIn(now.removals, removal)),
    ...marksOf(is).filter((removal) => isBack || isIn(now.removals, removal) || !isIn(was.removals, removal)),
  ]
}

const asNew = (half: Item): Item =>
  withRemovals({ ...half, parts: half.parts.filter(isNeed), ticks: [], next_time: [], touches: [] }, [])

const onlyOnHalf: readonly ItemDid['did'][] = ['ticked', 'put_off']

const itemDeeds = (made: Made, deed: ItemDid, countHome: (item: Item) => Item): Deeds<Item> => {
  const merge = (half: Item): Item => {
    const item = isAddedAgain(half, made, deed) ? asNew(half) : half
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
      const side = after[changed]
      const [wereGone, areGone] = [isGoneFromBoth(before), isGoneFromBoth(after)]
      const usual = areGone && !wereGone ? merge(withTouchesOf(now, before, after)) : merged
      const was = wereGone && !areGone ? stillOn(now, before) : onListOfBoth(before)
      const is = areGone ? was : onListOfBoth(after)
      const isHalf = takesOff(deed) && (isTakenIn(side, made) || (isGone(side) && !areGone))

      const told = {
        ...(isHalf ? now : usual),
        seq: made.seq,
        parts: partsOnto(was.parts, is.parts, now.parts, deed.did === 'amount' ? made : null),
        ...allTicksOnto(was, is, now, isHalf || onlyOnHalf.includes(deed.did) ? now : usual),
      }

      return areGone
        ? told
        : withRemovals(withTouchesOf(told, before, after), removalsOnto(before, after, changed, [now, told]))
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

const isCountedAs = (before: Stock, now: Thing): boolean =>
  countOf(before) === countOf(stockIn(now.stock, before.place_id))

const isUsedUpBefore = (now: Thing, made: Made, place_id: string | null): boolean => {
  const used_up = usedUpIn(now, place_id)

  return used_up !== null && compareTimes(used_up.at, made.at) < 0
}

const isCountedSince = (before: Stock, now: Thing, made: Made): boolean =>
  !isCountedAs(before, now) || isUsedUpBefore(now, made, before.place_id)

type Where = Pick<Stock, 'spot' | 'spot_at'>

const whenCountedSince = (deed: ThingDeed, now: Stock, usual: Stock, where: Where): Stock => {
  if (deed.did === 'moved' && deed.amount === null) return now

  return { ...(deed.did === 'counted' && now.level !== 'out' ? now : usual), ...where }
}

const stockOnto = (
  { was, is }: { was: readonly Stock[]; is: readonly Stock[] },
  now: Thing,
  usual: Thing,
  made: Made,
  deed: ThingDeed,
): Stock[] =>
  [...new Set([...now.stock, ...is].map(({ place_id }) => place_id))].flatMap((place_id) => {
    const [before, after, current] = [was, is, now.stock].map((all) => stockIn(all, place_id))
    if (before === undefined || after === undefined || current === undefined) return []
    const whole = stockIn(usual.stock, place_id)
    const isLeft = is.some((one) => one.place_id === place_id)
    const { spot, spot_at } = isLeft && current.spot === before.spot ? after : whole
    if (isCountedSince(before, now, made)) {
      const there = isUsedUpBefore(now, made, place_id) ? withoutUsedUp(now)(current) : current

      return [whenCountedSince(deed, there, whole, { spot, spot_at })]
    }
    if (isSameStock(before, after)) return [{ ...current, spot, spot_at }]
    const since = current.added.filter(({ id }) => !before.added.some((one) => one.id === id))

    return isLeft || since.length > 0 ? [{ ...after, spot, spot_at, added: [...after.added, ...since] }] : []
  })

const isStillAsJoined = (was: readonly Stock[], now: Thing, made: Made, place_id: string | null): boolean =>
  !isCountedSince(stockIn(was, place_id), now, made)

const isBeside = (half: Thing, side: Side, shown: Side | null): boolean => isGone(half) && side !== shown

const isUsedUpInHalf = (
  half: Thing,
  made: Made,
  was: readonly Stock[],
  now: Thing,
  place_id: string | null,
): boolean =>
  isCountedAs(stockIn(was, place_id), now) &&
  (isTakenIn(half, made) || stockIn(half.stock, place_id).level === 'out')

const stockWith = (both: Sides<Thing>, side: Side): Stock[] =>
  stockOfBoth({ ...both, [side]: { ...both[side], removed: null } })

const thingDeeds = (made: Made, deed: ThingDeed): Deeds<Thing> => {
  const merge = (thing: Thing): Thing => mergeThing(thing, made, deed)

  return {
    merge: (half) => {
      const isAnew = isAddedAgain(half, made, deed) || (deed.did === 'put_away' && isKnownGone(half, made))

      return merge(isAnew ? withRemovals({ ...half, stock: [], touches: [] }, []) : half)
    },
    onto: (before, after, changed) => (now, merged) => {
      const side = after[changed]
      const [wereGone, areGone] = [isGoneFromBoth(before), isGoneFromBoth(after)]
      const usual = areGone && !wereGone ? merge(withTouchesOf(now, before, after)) : merged
      const last = lastThere(before)
      const was = wereGone ? stockWith(before, last) : stockOfBoth(before)
      const is = areGone ? (wereGone ? stockWith(after, last) : was) : stockOfBoth(after)
      const isHalf =
        deed.did === 'used_up'
          ? isBeside(side, changed, areGone ? last : null) ||
            isUsedUpInHalf(side, made, was, now, deed.place_id)
          : deed.did === 'removed' && (isTakenIn(side, made) || (isGone(side) && !areGone))
      const told = isHalf ? now : usual
      const isNotSettled = (removal: Removal): boolean =>
        isWhole(removal) || isIn(told.removals, removal) || isStillAsJoined(was, now, made, removal.place_id)
      const changedThing = {
        ...told,
        seq: made.seq,
        other_names: deed.did === 'details' ? withNames(now, told.other_names) : told.other_names,
        stock: stockOnto({ was, is }, now, usual, made, deed),
      }

      return withLevels(
        areGone
          ? changedThing
          : withRemovals(
              withTouchesOf(changedThing, before, after),
              removalsOnto(before, after, changed, [now, told]).filter(isNotSettled),
            ),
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

const withKeptHalves = <One extends Row>(
  now: One,
  joins: readonly Joined<One>[],
  back: (half: One, row: One) => One,
): Joined<One>[] =>
  joins.reduceRight<Joined<One>[]>((later, joined) => {
    const row = later.flatMap(({ one, other }) => [one, other]).find(({ id }) => id === joined.one.id) ?? now
    const side = lastThere(joined)
    const isKept = isGoneFromBoth(joined) && !isGone(row)

    return [isKept ? { ...joined, [side]: back(joined[side], row) } : joined, ...later]
  }, [])

const thereAgain = <One extends Row>(half: One, row: One): One =>
  withRemovals(
    withTouches(
      half,
      row.touches.filter(({ seq }) => seq > goneSince(half)),
    ),
    half.removals.filter((removal) => !isWhole(removal)),
  )

const countedNow = (db: Database, item: Item): Item => {
  const [home] = item.thing_id === null ? [] : readThings(db, [thingIdOf(db, item.thing_id)])

  return withTotals({ ...item, bought: boughtForNeedsOf(db, item) }, homeOf(home))
}

const itemJoinsNow = (db: Database, now: Item, seen: number): Joined<Item>[] =>
  withKeptHalves(now, itemJoins(db, now.id, seen), (half, row) => ({
    ...thereAgain(half, row),
    ticks: amongThose(half.ticks, row.ticks),
    next_time: amongThose(nextTimesOf(half), nextTimesOf(row)),
  })).map(inBoth((half) => countedNow(db, half)))

const thingJoinsNow = (db: Database, now: Thing, seen: number): Joined<Thing>[] =>
  withKeptHalves(now, thingJoins(db, now.id, seen), thereAgain)

const saveItemJoins = (db: Database, joins: readonly Joined<Item>[]): void => {
  for (const { seq, ...sides } of joins) {
    db.update(joinedItems).set(itemsToKeep(sides)).where(eq(joinedItems.seq, seq)).run()
  }
}

const saveThingJoins = (db: Database, joins: readonly Joined<Thing>[]): void => {
  for (const { seq, ...sides } of joins) {
    db.update(joinedThings).set(thingsToKeep(sides)).where(eq(joinedThings.seq, seq)).run()
  }
}

const inBoth =
  <One>(change: (half: One) => One) =>
  (joined: Joined<One>): Joined<One> => ({
    ...joined,
    one: change(joined.one),
    other: change(joined.other),
  })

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
  const halves = halvesOf(itemJoinsNow(db, item, seen)).map(({ row }) => row)

  return halves.length === 0
    ? [item]
    : halves.filter((half) => !isGone(half)).map((half) => halfNow(item, half))
}

export const halfSeen = (db: Database, item: Item, id: string, seen: number): Item => {
  const half = halvesOf(itemJoinsNow(db, item, seen)).find(({ row }) => hasId(row, id))

  return half === undefined ? item : halfNow(item, half.row)
}

type Goods = Pick<Item, 'name' | 'thing_id'>

const thingHalfFor = (
  db: Database,
  now: Thing,
  { name, thing_id }: Goods,
  seen: number,
): Half<Thing> | undefined => {
  const halves = halvesOf(thingJoinsNow(db, now, seen))

  return (
    halfOwning(halves, name) ??
    halves.find(({ row }) => row.id === thing_id && row.id !== now.id) ??
    halves.find(({ row }) => hasName(row, name))
  )
}

export const thingHalfOf = (db: Database, id: string, goods: Goods, seen: number): string => {
  const [half] = readThings(db, [id]).flatMap((now) => thingHalfFor(db, now, goods, seen) ?? [])
  if (half !== undefined) return half.row.id
  const { thing_id } = goods

  return thing_id !== null && thingIdOf(db, thing_id) === id ? thing_id : id
}

const outwards = <One extends Row>(joins: readonly Joined<One>[], { from, row }: Half<One>): One[] =>
  joins.slice(from).reduce<{ id: string; rows: One[] }>(
    ({ id, rows }, joined) => {
      const side = names.map((name) => joined[name]).find((one) => one.id === id)

      return side === undefined ? { id, rows } : { id: joined.one.id, rows: [...rows, side] }
    },
    { id: row.id, rows: [] },
  ).rows

const goneAs = <One extends Row>(
  now: One,
  joins: readonly Joined<One>[],
  half: Half<One> | undefined,
): One => {
  const gone = half === undefined ? undefined : outwards(joins, half).find(isGone)

  return { ...now, removed: gone?.removed ?? now.removed }
}

export const thingGoneFor = (db: Database, now: Thing, goods: Goods, seen: number): Thing => {
  if (!isGone(now)) return now
  const joins = thingJoinsNow(db, now, seen)

  return goneAs(
    now,
    joins,
    halfFor(joins, now, { id: thingHalfOf(db, now.id, goods, seen), name: undefined }),
  )
}

type Added = Pick<Item, 'id' | 'name'>

export const thingGoneForAdded = (db: Database, now: Thing, added: Added, seen: number): Thing => {
  if (!isGone(now)) return now
  const joins = thingJoinsNow(db, now, seen)

  return goneAs(now, joins, halfFor(joins, now, added))
}

export const itemGoneForAdded = (db: Database, now: Item, added: Added, seen: number): Item => {
  if (!isGone(now)) return now
  const joins = itemJoinsNow(db, now, seen)

  return goneAs(now, joins, halfFor(joins, now, added))
}

export interface Taken {
  item: Item
  taken: Item | null
}

const isBack = (before: Item, after: Item): boolean => isGone(before) && !isGone(after)

const isLeftover = ({ parts, ticks, touches }: Item): boolean =>
  parts.length === 0 && ticks.length === 0 && !touches.some(isLasting)

const withNeeds =
  (made: Made, { parts, drops }: ItemDid & { did: 'needs' }, isNewFor: (half: Item, id: string) => boolean) =>
  (half: Item): Item => {
    const own = new Map(half.parts.filter(isNeed).map((part) => [part.id, part]))
    const changed = parts.filter(({ id }) => own.has(id) || isNewFor(half, id))
    const gone = drops.filter((id) => own.has(id))
    if (changed.length === 0 && gone.length === 0) return half

    const { list_id, id: item_id } = half
    const change = (deed: Exclude<ItemDid, { did: 'added' }>, one: Item): Item =>
      mergeItem([one], made, { list_id, item_id, deed }) ?? one
    const needs_more = changed.some((want) => isMore({ want, part: own.get(want.id) }))
    const bought = isGone(half) && needs_more ? half.parts.filter((part) => !isNeed(part)) : []
    const after = change(
      { did: 'needs', parts: changed, drops: [...gone, ...bought.map(({ id }) => id)], needs_more },
      half,
    )

    return isLeftover(after) ? change({ did: 'not_needed' }, after) : after
  }

const changeNeedsOfHalves = (
  db: Database,
  item_id: string,
  made: Made,
  deed: ItemDid & { did: 'needs' },
): Item[] => {
  const joins = itemJoins(db, item_id, 0)
  const known = new Set(joins.flatMap(({ one, other }) => [...one.parts, ...other.parts]).map(({ id }) => id))
  const change = withNeeds(made, deed, (half, id) => half.id === item_id && !known.has(id))
  saveItemJoins(db, joins.map(inBoth(change)))

  return halvesOf(joins).flatMap(({ row }) => (isGone(row) && !isGone(change(row)) ? [change(row)] : []))
}

const withNeedsChanged = (
  db: Database,
  { now, usual, made }: { now: Item; usual: Item; made: Made },
  deed: ItemDid & { did: 'needs' },
): Taken => {
  const halves = changeNeedsOfHalves(db, now.id, made, deed)
  needAgain(db, now.id, isBack(now, usual) && halves.length === 0 ? 'all of it' : halves, deed.did)

  return { item: usual, taken: null }
}

type Telling = 'added' | 'ticked' | 'unticked' | 'brought_back' | 'kept'

const tellings: readonly Telling[] = ['added', 'ticked', 'unticked', 'brought_back', 'kept']

const toldOf =
  (made: Made, did: Telling) =>
  (half: Item): Item => {
    const isNews = (tick: Tick): boolean => !knows(made, tick)
    if (did !== 'kept') {
      return {
        ...half,
        ticks: did === 'added' || did === 'unticked' ? half.ticks.filter(isNews) : half.ticks,
        next_time: did === 'unticked' ? nextTimesOf(half) : nextTimesOf(half).filter(isNews),
      }
    }
    if (half.kept === null) return half

    return mergeItem([half], made, { list_id: half.list_id, item_id: half.id, deed: { did } }) ?? half
  }

const madeOf = <One extends Row>(known: readonly Joined<One>[], id: string): Joined<One>[] => {
  const about = new Set([id])

  return known.toReversed().filter(({ one, other }) => {
    if (!about.has(one.id)) return false
    about.add(other.id)

    return true
  })
}

const withAllChanged = (
  db: Database,
  { now, usual }: { now: Item; usual: Item },
  { did }: ItemDid,
): Taken => {
  if (isBack(now, usual)) needAgain(db, now.id, 'all of it', did)

  return { item: usual, taken: isGone(usual) && !isGone(now) ? now : null }
}

interface Changing<One> {
  now: One
  usual: One
  made: Made
  joins_seen: number
}

const withHalfChanged = (
  db: Database,
  { now, usual, made }: Changing<Item>,
  { joins, half: { from, row } }: { joins: readonly Joined<Item>[]; half: Half<Item> },
  deed: ItemDid,
): Taken => {
  const deeds = itemDeeds(made, deed, (one) => countedNow(db, one))
  const changed = deeds.merge(row)
  if (isBack(row, changed) && !isAddedAgain(row, made, deed)) needAgain(db, now.id, [changed], deed.did)

  const passed = passOn(deeds, joins.slice(from), row.id, (_, merged) => merged)
  saveItemJoins(db, passed.joins)
  const item = passed.onto(now, usual)
  if (isBack(now, item) && !isBack(row, changed)) needAgain(db, now.id, 'all of it', deed.did)
  if (isGone(now) || isGone(item)) return { item, taken: isGone(now) ? null : now }

  const isTaken = isBack(changed, row) && isTakenIn(item, made)

  return { item, taken: isTaken ? { ...halfNow(now, row), id: now.id, thing_id: now.thing_id } : null }
}

export const changeHalfOfItem = (
  db: Database,
  changing: Changing<Item>,
  id: string,
  deed: ItemDid,
): Taken => {
  if (deed.did === 'needs') return withNeedsChanged(db, changing, deed)

  const { now, made, joins_seen } = changing
  const joins = deed.did === 'not_needed' ? [] : itemJoinsNow(db, now, joins_seen)
  const half = halfFor(joins, now, { id, name: deed.did === 'added' ? deed.name : undefined })
  const telling = tellings.find((did) => did === deed.did)
  if (telling !== undefined) {
    const known = itemJoins(db, now.id, 0).filter(({ seq }) => seq <= joins_seen)
    saveItemJoins(db, madeOf(known, half?.row.id ?? now.id).map(inBoth(toldOf(made, telling))))
  }

  return half === undefined
    ? withAllChanged(db, changing, deed)
    : withHalfChanged(db, changing, { joins, half }, deed)
}

export const changeHalfOfThing = (
  db: Database,
  { now, made, joins_seen }: Omit<Changing<Thing>, 'usual'>,
  id: string,
  deed: ThingDeed,
): Thing => {
  const usual = mergeThing(now, made, deed)
  const joins = thingJoinsNow(db, now, joins_seen)
  const half = halfFor(joins, now, { id, name: deed.did === 'added' ? deed.name : undefined })
  if (deed.did === 'kept' || deed.did === 'kept_there') {
    const keep = (one: Thing): Thing => (one.kept === null ? one : mergeThing(one, made, deed))
    const known = thingJoins(db, now.id, 0).filter(({ seq }) => seq <= joins_seen)
    saveThingJoins(db, madeOf(known, half?.row.id ?? now.id).map(inBoth(keep)))
  }
  if (half === undefined) return usual

  const { from, row } = half
  const passed = passOn(thingDeeds(made, deed), joins.slice(from), row.id, (_, merged) => merged)
  saveThingJoins(db, passed.joins)

  return passed.onto(now, usual)
}

export const movedFrom = (place_id: string, id: string): string => `${id}-from-${place_id}`

interface Within {
  row: Thing
  added_id: string
  isCounted: boolean
}

const withoutPlace = (
  now: Thing,
  joins: readonly Joined<Thing>[],
  made: Made,
  place_id: string,
): Joined<Thing>[] => {
  const rows = new Map<string, Within>([
    [now.id, { row: now, added_id: movedFrom(place_id, now.id), isCounted: false }],
  ])

  return joins.toReversed().flatMap((joined) => {
    const within = rows.get(joined.one.id)
    if (within === undefined) return []
    const last = isGoneFromBoth(joined) ? lastThere(joined) : null
    const was = last === null ? stockOfBoth(joined) : stockWith(joined, last)
    const isCounted = within.isCounted || !isStillAsJoined(was, within.row, made, place_id)
    const without = (name: Side): Thing => {
      const { [name]: row, seq } = joined
      const added_id = name === last ? within.added_id : movedFrom(place_id, `${seq}-${name}`)
      rows.set(row.id, { row, added_id, isCounted })
      const moved = mergeThing(row, made, { did: 'place_removed', place_id, added_id })
      const isInRow = !isGone(row) || isCounted

      return isInRow ? { ...moved, stock: row.stock.filter((one) => one.place_id !== place_id) } : moved
    }

    return [{ ...joined, other: without('other'), one: without('one') }]
  })
}

export const forgetPlaceInHalves = (db: Database, made: Made, place_id: string): void => {
  const about = db
    .selectDistinct({ thing_id: joinedThings.thing_id })
    .from(joinedThings)
    .where(
      or(
        gt(sql`instr(${joinedThings.one}, ${place_id})`, 0),
        gt(sql`instr(${joinedThings.other}, ${place_id})`, 0),
      ),
    )
    .all()
  const things = readThings(
    db,
    about.map(({ thing_id }) => thing_id),
  )
  for (const now of things) {
    saveThingJoins(db, withoutPlace(now, thingJoinsNow(db, now, 0), made, place_id))
  }
}
