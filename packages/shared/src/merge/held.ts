import type { Author, Deed, Kept, Removal, Touch } from '../types.ts'

import { isSamePerson } from '../people.ts'

export interface Made {
  seq: number
  seen: number
  by: Author
  at: string
}

type Done = Pick<Made, 'seq' | 'by' | 'at'> & { did?: Deed }

export interface Held {
  seq: number
  touches: Touch[]
  removals: Removal[]
  kept: Kept | null
  removed: Removal | null
}

export interface Fields {
  seq: number
  written: Record<string, string>
}

export const compareTimes = (one: string, other: string): number => Date.parse(one) - Date.parse(other)

const compareTexts = (one: string, other: string): number => (one === other ? 0 : one < other ? -1 : 1)

export const compareDone = (one: Done, other: Done): number =>
  compareTimes(one.at, other.at) || compareTexts(one.by.id, other.by.id)

export const inOrder = <One extends { id: string; at: string }>(all: readonly One[]): One[] =>
  all.toSorted((one, other) => compareTimes(one.at, other.at) || compareTexts(one.id, other.id))

const isByNeeds = ({ did }: { did?: Deed }): boolean => did === 'needs'

const isSameDoer = (one: Pick<Done, 'by' | 'did'>, other: Pick<Done, 'by' | 'did'>): boolean =>
  isByNeeds(one) === isByNeeds(other) && isSamePerson(one.by, other.by)

export const knows = (later: Made & { did?: Deed }, earlier: Done): boolean =>
  earlier.seq <= later.seen ||
  (isByNeeds(later) && isByNeeds(earlier)) ||
  (isSameDoer(later, earlier) && compareTimes(earlier.at, later.at) <= 0)

export const winsOver = (
  made: Made,
  written: { seq: number; at: string },
  value: unknown,
  current: unknown,
): boolean => {
  const later = compareTimes(made.at, written.at)
  if (later !== 0) return later > 0
  if (written.seq <= made.seen) return true

  return compareTexts(JSON.stringify(value), JSON.stringify(current)) > 0
}

export const mayWrite = (
  { seq, written }: Fields,
  made: Made,
  field: string,
  value: unknown,
  current: unknown,
): boolean => {
  const at = written[field]

  return at === undefined || winsOver(made, { seq, at }, value, current)
}

export const hasId = (held: { id: string; also_ids: string[] }, id: string): boolean =>
  held.id === id || held.also_ids.includes(id)

export const isTakenByOther = ({ removed }: Pick<Held, 'removed'>, made: Made): boolean =>
  removed !== null && !isSameDoer(removed, made) && !knows(made, removed)

const inPlace: readonly Deed[] = ['counted', 'put_away', 'moved', 'kept_there']

export const isInPlace = ({ did }: Touch): boolean => inPlace.includes(did)

const placeOf = (touch: Touch): string => (isInPlace(touch) ? `in ${touch.place_id ?? ''}` : '')

const isFollowedBy = (one: Touch, other: Touch): boolean =>
  one !== other &&
  one.seq < other.seq &&
  compareTimes(one.at, other.at) <= 0 &&
  placeOf(one) === placeOf(other) &&
  isSameDoer(one, other)

const addTouch = (touches: readonly Touch[], touch: Touch): Touch[] =>
  [...touches.filter((one) => isInPlace(one) || !isFollowedBy(one, touch)), touch].toSorted(
    (one, other) =>
      compareDone(one, other) ||
      compareTexts(one.place_id ?? '', other.place_id ?? '') ||
      one.seq - other.seq,
  )

const isWhole = ({ did }: Removal): boolean => did !== 'used_up'

const covers = (removal: Removal, touch: Touch): boolean =>
  isWhole(removal) || (isInPlace(touch) && removal.place_id === touch.place_id)

const isSameScope = (one: Removal, other: Removal): boolean =>
  isWhole(one) === isWhole(other) && one.place_id === other.place_id

const clashing = (touches: readonly Touch[], removal: Removal): Touch[] =>
  touches.filter(
    (touch) =>
      !knows(removal, touch) &&
      covers(removal, touch) &&
      (isWhole(removal) || compareTimes(touch.at, removal.at) <= 0),
  )

const lastOfEach = (touches: readonly Touch[]): Touch[] =>
  touches.filter(
    (touch, at) =>
      !touches.slice(at + 1).some((later) => placeOf(later) === placeOf(touch) && isSameDoer(later, touch)),
  )

const lastOf = (removals: readonly Removal[]): Removal | null => removals.toSorted(compareDone).at(-1) ?? null

type Removed = Pick<Held, 'touches' | 'removals'>

const isUnhindered = ({ touches }: Removed, removal: Removal): boolean =>
  clashing(touches, removal).length === 0

const removalOfAll = (held: Removed): Removal | null => {
  const whole = held.removals.filter(isWhole)

  return whole.some((removal) => isUnhindered(held, removal)) ? lastOf(whole) : null
}

const isUnhinderedAfter = ({ touches }: Removed, last: Removal | null, removal: Removal): boolean =>
  clashing(touches, removal).every(({ at }) => last !== null && compareTimes(at, last.at) <= 0)

export const usedUpIn = (held: Removed, place_id: string | null): Removal | null =>
  held.removals
    .filter((removal) => !isWhole(removal) && removal.place_id === place_id)
    .toSorted(compareDone)
    .reduce<Removal | null>(
      (last, removal) => (isUnhinderedAfter(held, last, removal) ? removal : last),
      null,
    )

export const goneSince = (held: Removed): number =>
  Math.min(
    ...held.removals
      .filter((removal) => isWhole(removal) && isUnhindered(held, removal))
      .map(({ seq }) => seq),
  )

export const isInForce = (held: Removed, removal: Removal): boolean => {
  if (isWhole(removal)) return removalOfAll(held) !== null

  return isUnhinderedAfter(held, usedUpIn(held, removal.place_id), removal)
}

export const removalOf = (made: Made, did: Deed, place_id: string | null = null): Removal => ({
  ...made,
  did,
  place_id,
})

export const touchOf = (made: Made, did: Deed, more: Partial<Touch> = {}): Touch => ({
  seq: made.seq,
  by: made.by,
  at: made.at,
  did,
  amount: null,
  unit: null,
  text: null,
  place_id: null,
  ...more,
})

const heldBack = (held: Held): Removal | null => {
  const waiting = held.removals.filter((removal) => !isInForce(held, removal))
  const whole = waiting.filter(isWhole)

  return lastOf(whole.length > 0 ? whole : waiting)
}

const marked = <One extends Held>(held: One): One => {
  const removed = removalOfAll(held)
  const removal = removed === null ? heldBack(held) : null

  return {
    ...held,
    removed,
    kept: removal === null ? null : { removal, because: lastOfEach(clashing(held.touches, removal)) },
  }
}

export const withRemovals = <One extends Held>(held: One, removals: readonly Removal[]): One =>
  marked({ ...held, removals: removals.toSorted(compareDone) })

const isSettledBy = (held: Removed, made: Made & { did: Deed }, removal: Removal): boolean => {
  if (!knows(made, removal)) return false
  if (isByNeeds(made) && isByNeeds(removal)) return true
  if (removal.seq > made.seen) return isWhole(removal)
  if (!isWhole(removal) && !isInForce(held, removal)) return false

  return held.removals.some(
    (other) => isSameScope(other, removal) && knows(made, other) && isUnhindered(held, other),
  )
}

export const withTouch = <One extends Held>(held: One, made: Made, touch: Touch): One =>
  marked({
    ...held,
    touches: addTouch(held.touches, touch),
    removals: held.removals.filter(
      (removal) => !covers(removal, touch) || !isSettledBy(held, { ...made, did: touch.did }, removal),
    ),
  })

const isRegretted = ({ touches }: Removed, removal: Removal): boolean =>
  isWhole(removal) &&
  touches.some((touch) => isSameDoer(touch, removal) && compareTimes(touch.at, removal.at) > 0)

export const withRemoval = <One extends Held>(held: One, removal: Removal): One => {
  if (isRegretted(held, removal)) return held

  const unknown = held.removals.filter((other) => !isSameScope(other, removal) || other.seq > removal.seen)

  return marked({ ...held, removals: [...unknown, removal].toSorted(compareDone) })
}

const withoutKnown = <One extends Held>(held: One, made: Made, isMeant: (removal: Removal) => boolean): One =>
  marked({
    ...held,
    removals: held.removals.filter((removal) => !isMeant(removal) || !knows(made, removal)),
  })

export const withKept = <One extends Held>(held: One, made: Made): One =>
  withoutKnown(withTouch(held, made, touchOf(made, 'kept')), made, isWhole)

export const withPlaceKept = <One extends Held>(held: One, made: Made, place_id: string | null): One =>
  withoutKnown(
    withTouch(held, made, touchOf(made, 'kept_there', { place_id })),
    made,
    (removal) => !isWhole(removal) && removal.place_id === place_id,
  )

export const withCounts = <One extends Held>(
  held: One,
  countedAt: (place_id: string | null) => string | null,
): One => {
  const isBeforeCount = ({ place_id, at }: { place_id: string | null; at: string }): boolean => {
    const counted = countedAt(place_id)

    return counted !== null && compareTimes(at, counted) < 0
  }

  return marked({
    ...held,
    touches: held.touches.filter(
      (touch) =>
        !isInPlace(touch) ||
        !isBeforeCount(touch) ||
        !held.touches.some((other) => isFollowedBy(touch, other)),
    ),
    removals: held.removals.filter((removal) => isWhole(removal) || !isBeforeCount(removal)),
  })
}

export const withoutPlace = <One extends Held>(held: One, place_id: string): One =>
  marked({
    ...held,
    removals: held.removals.filter((removal) => removal.place_id !== place_id),
  })

export const withoutText = <One extends Held>(held: One, seq: number): One =>
  marked({
    ...held,
    touches: held.touches.map((touch) => (touch.seq === seq ? { ...touch, text: null } : touch)),
  })
