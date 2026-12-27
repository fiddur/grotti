import type { Author, Deed, Kept, Removal, Touch } from '../types.ts'

import { isSamePerson } from '../people.ts'

export interface Made {
  seq: number
  seen: number
  by: Author
  at: string
}

type Done = Pick<Made, 'seq' | 'by' | 'at'>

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

export const knows = (later: Made, earlier: Done): boolean =>
  earlier.seq <= later.seen || (isSamePerson(later.by, earlier.by) && compareTimes(earlier.at, later.at) <= 0)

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

const isSamePlace = (one: Touch, other: Touch): boolean =>
  one.place_id === other.place_id && isSamePerson(one.by, other.by)

const replaceTouch = (touches: readonly Touch[], touch: Touch): Touch[] =>
  [...touches.filter((one) => !isSamePlace(one, touch)), touch].toSorted(
    (one, other) => compareDone(one, other) || compareTexts(one.place_id ?? '', other.place_id ?? ''),
  )

const isWhole = ({ did }: Removal): boolean => did !== 'used_up'

const covers = (removal: Removal, { place_id }: Touch): boolean =>
  isWhole(removal) || removal.place_id === place_id

const isSameScope = (one: Removal, other: Removal): boolean =>
  isWhole(one) === isWhole(other) && one.place_id === other.place_id

const clashing = (touches: readonly Touch[], removal: Removal): Touch[] =>
  touches.filter((touch) => !knows(removal, touch) && covers(removal, touch))

const lastOf = (removals: readonly Removal[]): Removal | null => removals.toSorted(compareDone).at(-1) ?? null

type Removed = Pick<Held, 'touches' | 'removals'>

const isUnhindered = ({ touches }: Removed, removal: Removal): boolean =>
  clashing(touches, removal).length === 0

const inForce = (held: Removed, removals: readonly Removal[]): Removal | null =>
  removals.some((removal) => isUnhindered(held, removal)) ? lastOf(removals) : null

const removalOfAll = (held: Removed): Removal | null => inForce(held, held.removals.filter(isWhole))

const isInForce = (held: Removed, removal: Removal): boolean =>
  inForce(
    held,
    held.removals.filter((other) => isSameScope(other, removal)),
  ) !== null

export const usedUpIn = (held: Removed, place_id: string | null): Removal | null =>
  inForce(
    held,
    held.removals.filter((removal) => !isWhole(removal) && removal.place_id === place_id),
  )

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
    kept: removal === null ? null : { removal, because: clashing(held.touches, removal) },
  }
}

const isRegret = (made: Made, removal: Removal): boolean => removal.seq > made.seen && knows(made, removal)

export const withTouch = <One extends Held>(held: One, made: Made, touch: Touch): One => {
  const isOver = (removal: Removal): boolean =>
    covers(removal, touch) &&
    (isRegret(made, removal) || (isUnhindered(held, removal) && knows(made, removal)))

  return marked({
    ...held,
    touches: replaceTouch(held.touches, touch),
    removals: held.removals.filter((removal) => !isOver(removal)),
  })
}

export const withRemoval = <One extends Held>(held: One, removal: Removal): One => {
  const others = held.removals.filter(
    (other) => !isSameScope(other, removal) || !isSamePerson(other.by, removal.by),
  )

  return marked({ ...held, removals: [...others, removal].toSorted(compareDone) })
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
    withTouch(held, made, touchOf(made, 'kept', { place_id })),
    made,
    (removal) => !isWhole(removal) && removal.place_id === place_id,
  )
