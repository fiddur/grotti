import type { Item, Quantity } from '@grotti/shared'

import { findUnit, nameKey, readItem, tidy, unitKey, unitLabel } from '@grotti/shared'

import { newId } from '../tokens.ts'

export interface Face {
  name: string
  quantity: Quantity | null
  is_ticked: boolean
}

type Field = keyof Face

export interface Ours extends Face {
  id: string
  seq: number
  thing_id: string | null
}

export interface Theirs extends Face {
  id: string
}

export interface Pair {
  item_id: string
  row_id: string
  seen: number
  ours: Face
  theirs: Face | null
  tries: number
}

export interface Agreed {
  pairs: Pair[]
  leaving: string[]
  seen: number
  read_at: string | null
  held: { since: string; reads: number } | null
  gone_since: string | null
}

export type Step =
  | { do: 'change'; item_id: string; seen: number; to: Partial<Face> }
  | { do: 'take_off'; item_id: string; seen: number; at: string | null }
  | { do: 'add'; row: Theirs }

export interface RowChange {
  id: string
  to: Partial<Face>
}

export interface Sending {
  created: Theirs[]
  changed: RowChange[]
  deleted: string[]
}

export const NOTHING_AGREED: Agreed = {
  pairs: [],
  leaving: [],
  seen: 0,
  read_at: null,
  held: null,
  gone_since: null,
}

const LONGEST_NAME = 200
const LONGEST_UNIT = 40
const MOST = 1_000_000
const PIECES = 'st'
const MANY = 5
const SOME = 2
const HOLD = 3 * 60 * 1000
const READS = 4
const TRIES = 3
const TRIES_IN_ALL = 2 * TRIES

const fields: readonly Field[] = ['name', 'quantity', 'is_ticked']

const rounded = (amount: number): number => tidy(Number(amount.toFixed(3)))

const inIca = ({ amount, unit }: Quantity): Quantity => ({
  amount: rounded(amount),
  unit: unit === null ? PIECES : unitLabel(unit, amount, 'sv'),
})

const spelled = ({ amount, unit }: Quantity): string => `${String(amount).replace('.', ',')} ${unit}`

const oneQuantity = (all: readonly Quantity[]): Quantity | null => {
  const [first, ...rest] = all.map(inIca).filter(({ amount }) => amount > 0)
  if (first === undefined) return null
  const unit = [first.unit, ...rest.map(spelled)].join(' + ')

  return unit.length > LONGEST_UNIT ? null : { ...first, unit }
}

export const oursOf = ({ id, seq, name, thing_id, to_buy, ticks }: Item): Ours => ({
  id,
  seq,
  thing_id,
  name,
  quantity: oneQuantity(to_buy),
  is_ticked: ticks.length > 0,
})

export const isForIca = ({ removed, enough }: Item): boolean => removed === null && !enough

const quantityIn = (amount: number | null, unit: string | null): Quantity | null => {
  if (amount === null || !Number.isFinite(amount)) return null
  const known = rounded(amount)
  const text = unit?.normalize('NFC').trim().replaceAll(/\s+/g, ' ') ?? ''
  if (known <= 0 || known > MOST || text.length > LONGEST_UNIT) return null

  return { amount: known, unit: text === '' ? null : (findUnit(text)?.id ?? text) }
}

export interface IcaRow {
  id: string
  name: string
  amount: number | null
  unit: string | null
  is_ticked: boolean
  is_placed?: boolean
}

const tidied = (text: string): string => text.normalize('NFC').trim().replaceAll(/\s+/g, ' ')

const readRow = (written: string, names: ReadonlySet<string>): ReturnType<typeof readItem> => {
  const read = readItem(written)

  return read.name === '' || names.has(written) ? { name: written, amount: null, unit: null } : read
}

export const theirsOf = (row: IcaRow, names: ReadonlySet<string> = new Set()): Theirs | undefined => {
  const { id, amount, unit, is_ticked } = row
  const written = tidied(row.name)
  if (written === '') return undefined
  const quantity = quantityIn(amount, unit)
  const read = quantity === null ? readRow(written, names) : { name: written, amount: null, unit: null }

  return {
    id,
    name: read.name.slice(0, LONGEST_NAME).trim(),
    quantity: quantity ?? quantityIn(read.amount, read.unit),
    is_ticked,
  }
}

export const theirsIn = (rows: readonly IcaRow[], { pairs }: Agreed, ours: readonly Ours[]): Theirs[] => {
  const names = new Set(
    [...ours, ...pairs.flatMap((pair) => [pair.ours, pair.theirs ?? pair.ours])].map(({ name }) =>
      tidied(name),
    ),
  )
  const known = new Map(pairs.map(({ row_id, theirs }) => [row_id, theirs]))

  return rows.flatMap((row) => {
    const before = known.get(row.id) ?? null

    return theirsOf(row, names) ?? (before === null ? [] : [{ id: row.id, ...before }])
  })
}

export const rowWith = (
  row: IcaRow,
  { name = row.name, quantity, is_ticked = row.is_ticked }: Partial<Face>,
): IcaRow => ({
  id: row.id,
  name,
  is_ticked,
  ...(quantity === undefined
    ? { amount: row.amount, unit: row.unit }
    : { amount: quantity?.amount ?? null, unit: quantity?.unit ?? null }),
})

const isSameQuantity = (one: Quantity | null, other: Quantity | null): boolean =>
  one === null || other === null
    ? one === other
    : one.amount === other.amount && (unitKey(one.unit) ?? PIECES) === (unitKey(other.unit) ?? PIECES)

const isSame = (field: Field, one: Face, other: Face): boolean =>
  field === 'quantity' ? isSameQuantity(one.quantity, other.quantity) : one[field] === other[field]

const only = (face: Face, some: readonly Field[]): Partial<Face> => ({
  ...(some.includes('name') ? { name: face.name } : {}),
  ...(some.includes('quantity') ? { quantity: face.quantity } : {}),
  ...(some.includes('is_ticked') ? { is_ticked: face.is_ticked } : {}),
})

const faceOf = ({ name, quantity, is_ticked }: Face): Face => ({ name, quantity, is_ticked })

const byId = <One extends { id: string }>(all: readonly One[]): Map<string, One> =>
  new Map(all.map((one) => [one.id, one]))

export const isUnreadable = ({ pairs }: Agreed, theirs: readonly Theirs[] | undefined): boolean => {
  if (theirs === undefined) return pairs.some((pair) => pair.theirs !== null)
  const rows = byId(theirs)
  const amounts = pairs.flatMap((pair) => {
    const row = rows.get(pair.row_id)

    return row === undefined || pair.theirs === null || pair.theirs.quantity === null ? [] : [row.quantity]
  })

  return amounts.length >= MANY && amounts.every((amount) => amount === null)
}

interface Taken {
  pair: Pair
  steps: Step[]
}

const takeChanges = (pair: Pair, ours: Ours | undefined, row: Theirs): Taken => {
  const { item_id, seen } = pair
  const known = pair.theirs ?? pair.ours
  const changed = fields.filter((field) => !isSame(field, known, row))
  const bringsBack = !row.is_ticked && changed.some((field) => field !== 'is_ticked')
  const wanted = changed.filter((field) =>
    ours === undefined ? bringsBack : isSame(field, ours, pair.ours) && !isSame(field, ours, row),
  )
  const alike = fields.filter((field) => ours !== undefined && isSame(field, ours, row))
  const agreed = { ...pair.ours, ...only(row, [...alike, ...changed]) }
  const seen_there = ours !== undefined && alike.length === fields.length ? ours.seq : seen

  return {
    pair: { ...pair, seen: seen_there, ours: agreed, theirs: faceOf(row) },
    steps: wanted.length === 0 ? [] : [{ do: 'change', item_id, seen, to: only(row, wanted) }],
  }
}

const isManyAtOnce = (gone: readonly Pair[], pairs: readonly Pair[]): boolean => {
  const left = ({ theirs }: Pair): boolean => theirs !== null && !theirs.is_ticked
  const [missing, all] = [gone.filter(left).length, pairs.filter(left).length]

  return missing >= MANY && missing * 2 >= all
}

const heldFor = (before: Agreed['held'], now: Date): NonNullable<Agreed['held']> => ({
  since: before?.since ?? now.toISOString(),
  reads: (before?.reads ?? 0) + 1,
})

const isStillHeld = ({ since, reads }: NonNullable<Agreed['held']>, now: Date): boolean =>
  reads < READS || now.getTime() - Date.parse(since) < HOLD

const pairWith = (ours: Ours, row: Theirs): Taken => {
  const { id: item_id, seq: seen, name, quantity, is_ticked } = ours
  const takes = quantity === null && row.quantity !== null

  return {
    pair: {
      item_id,
      row_id: row.id,
      seen,
      ours: { name, quantity: row.quantity, is_ticked },
      theirs: faceOf(row),
      tries: 0,
    },
    steps: takes ? [{ do: 'change', item_id, seen, to: { quantity: row.quantity } }] : [],
  }
}

export type ThingNamed = (name: string) => string | null

const isLike = (thingNamed: ThingNamed, { name, thing_id }: Ours, row: Theirs): boolean =>
  nameKey(name) === nameKey(row.name) || (thing_id !== null && thingNamed(row.name) === thing_id)

interface Met {
  met: Taken[]
  added: Theirs[]
}

const meet = (
  fresh: readonly Theirs[],
  open: readonly Ours[],
  { without_row, thingNamed }: { without_row: ReadonlyMap<string, Pair>; thingNamed: ThingNamed },
): Met =>
  fresh.reduce<Met>(
    ({ met, added }, row) => {
      const used = new Set(met.map(({ pair }) => pair.item_id))
      const like = open.find((one) => !used.has(one.id) && isLike(thingNamed, one, row))
      if (like === undefined) return { met, added: [...added, row] }
      const before = without_row.get(like.id)
      const taken =
        before === undefined || before.theirs === null
          ? pairWith(like, row)
          : takeChanges({ ...before, row_id: row.id, tries: 0 }, like, row)

      return { met: [...met, taken], added }
    },
    { met: [], added: [] },
  )

export const takeIn = (
  { pairs, leaving, seen, read_at, held }: Agreed,
  {
    ours,
    theirs,
    now,
    thingNamed = () => null,
  }: { ours: readonly Ours[]; theirs: readonly Theirs[]; now: Date; thingNamed?: ThingNamed },
): { agreed: Agreed; steps: Step[] } => {
  const [items, rows] = [byId(ours), byId(theirs)]
  const missing = pairs.filter(({ row_id }) => !rows.has(row_id))
  const without_row = new Map(missing.map((pair) => [pair.item_id, pair]))
  const isTicked = ({ id, is_ticked }: Ours): boolean =>
    is_ticked || without_row.get(id)?.theirs?.is_ticked === true

  const paired_items = new Set(pairs.filter(({ row_id }) => rows.has(row_id)).map(({ item_id }) => item_id))
  const paired_rows = new Set([...pairs.map(({ row_id }) => row_id), ...leaving])
  const { met, added } = meet(
    theirs.filter(({ id, is_ticked }) => !paired_rows.has(id) && !is_ticked),
    ours.filter((one) => !paired_items.has(one.id) && !isTicked(one)),
    { without_row, thingNamed },
  )

  const met_items = new Set(met.map(({ pair }) => pair.item_id))
  const left = missing.filter(({ item_id }) => !met_items.has(item_id))
  const gone = left.filter((pair) => pair.theirs !== null)
  const was_emptied = (theirs.length === 0 || held !== null) && gone.length >= SOME
  const holding = was_emptied || isManyAtOnce(gone, pairs) ? heldFor(held, now) : null
  const is_held = holding !== null && isStillHeld(holding, now)
  const isBoughtAgain = ({ item_id }: Pair): boolean => {
    const one = items.get(item_id)

    return one !== undefined && isTicked(one) && added.some((row) => isLike(thingNamed, one, row))
  }
  const [waiting, taken_off] = [
    left.filter((pair) => pair.theirs === null || (is_held && !isBoughtAgain(pair))),
    gone.filter((pair) => !is_held || isBoughtAgain(pair)),
  ]
  const known = pairs.flatMap((pair): Taken[] => {
    const row = rows.get(pair.row_id)
    if (row !== undefined) return [takeChanges(pair, items.get(pair.item_id), row)]

    return waiting.includes(pair) ? [{ pair, steps: [] }] : []
  })

  return {
    agreed: {
      pairs: [...known, ...met].map(({ pair }) => pair),
      leaving,
      seen,
      read_at,
      held: is_held ? holding : null,
      gone_since: null,
    },
    steps: [
      ...[...known, ...met].flatMap(({ steps }) => steps),
      ...taken_off.map(({ item_id, seen: known_to }): Step => ({
        do: 'take_off',
        item_id,
        seen: known_to,
        at: read_at,
      })),
      ...added.map((row): Step => ({ do: 'add', row })),
    ],
  }
}

export const withAdded = (
  agreed: Agreed,
  row: Theirs,
  { item_id, theirs }: { item_id: string; theirs: readonly Theirs[] },
): Agreed => {
  const before = agreed.pairs.find((pair) => pair.item_id === item_id)
  const face = faceOf(row)
  if (before === undefined) {
    const pair = { item_id, row_id: row.id, seen: agreed.seen, ours: face, theirs: face, tries: 0 }

    return { ...agreed, pairs: [...agreed.pairs, pair] }
  }
  if (theirs.some(({ id }) => id === before.row_id)) {
    return { ...agreed, leaving: [...agreed.leaving, row.id] }
  }
  const ours = { ...face, name: before.ours.name }
  const moved = { ...before, row_id: row.id, ours, theirs: face, tries: 0 }

  return { ...agreed, pairs: agreed.pairs.map((pair) => (pair === before ? moved : pair)) }
}

const changesFor = ({ ours, theirs }: Pair, now: Ours): Field[] =>
  theirs === null ? [] : fields.filter((field) => !isSame(field, now, ours) && !isSame(field, now, theirs))

const newRowId = (): string => newId().toUpperCase()

const losesAmount = (pair: Pair, now: Ours): boolean =>
  now.quantity === null && changesFor(pair, now).includes('quantity')

const isAnother = (pair: Pair, now: Ours): boolean =>
  pair.theirs !== null &&
  changesFor(pair, now).includes('name') &&
  nameKey(now.name) !== nameKey(pair.theirs.name)

const isAsSent = ({ ours }: Pair, now: Ours): boolean => fields.every((field) => isSame(field, now, ours))

const isResting = (pair: Pair, now: Ours): boolean =>
  pair.theirs === null && pair.tries >= TRIES_IN_ALL && isAsSent(pair, now)

const readyToMake = (pair: Pair, now: Ours): Pair => {
  if (pair.theirs !== null || isResting(pair, now)) return pair
  const is_new = pair.tries > 0 && !isAsSent(pair, now)

  return {
    ...pair,
    row_id: is_new || pair.tries === TRIES ? newRowId() : pair.row_id,
    ours: faceOf(now),
    tries: is_new ? 0 : pair.tries,
  }
}

const rowFor = (one: Ours): Pair => ({
  item_id: one.id,
  row_id: newRowId(),
  seen: one.seq,
  ours: faceOf(one),
  theirs: null,
  tries: 0,
})

const withTextOf = (to: Partial<Face>, { name, quantity }: Theirs): Partial<Face> =>
  to.name === undefined && to.quantity === undefined ? to : { name, quantity, ...to }

export const sendOut = (
  before: Agreed,
  { ours, theirs }: { ours: readonly Ours[]; theirs: readonly Theirs[] },
): { agreed: Agreed; sending: Sending } => {
  const [items, rows] = [byId(ours), byId(theirs)]
  const held = before.pairs.flatMap((pair) => {
    const one = items.get(pair.item_id)

    return one === undefined ? [] : [{ pair, one }]
  })
  const replaced = held
    .filter(({ pair, one }) => losesAmount(pair, one) || isAnother(pair, one))
    .map(({ pair }) => pair.row_id)
  const kept = held.map(({ pair, one }) =>
    replaced.includes(pair.row_id)
      ? { ...pair, row_id: newRowId(), ours: faceOf(one), theirs: null }
      : readyToMake(pair, one),
  )
  const dropped = before.pairs.filter(({ item_id }) => !items.has(item_id)).map(({ row_id }) => row_id)
  const paired = new Set(kept.map(({ item_id }) => item_id))
  const pairs = [...kept, ...ours.filter(({ id, is_ticked }) => !paired.has(id) && !is_ticked).map(rowFor)]
  const leaving = [...new Set([...before.leaving, ...dropped, ...replaced])]

  return {
    agreed: { ...before, pairs, leaving },
    sending: {
      created: pairs.flatMap((pair) => {
        const one = items.get(pair.item_id)

        return one === undefined || pair.theirs !== null || isResting(pair, one)
          ? []
          : [{ id: pair.row_id, ...faceOf(one) }]
      }),
      changed: kept.flatMap((pair) => {
        const [one, row] = [items.get(pair.item_id), rows.get(pair.row_id)]
        const changed = one === undefined || row === undefined ? [] : changesFor(pair, one)

        return one === undefined || row === undefined || changed.length === 0
          ? []
          : [{ id: pair.row_id, to: withTextOf(only(one, changed), row) }]
      }),
      deleted: leaving.filter((id) => rows.has(id)),
    },
  }
}

export const isNothing = ({ created, changed, deleted }: Sending): boolean =>
  created.length + changed.length + deleted.length === 0

const triesAfter = (pair: Pair, is_as_before: boolean): number =>
  pair.theirs === null || is_as_before ? pair.tries + 1 : 1

const settled = (pair: Pair, one: Ours, before: Theirs | undefined, after: Theirs): Pair => {
  const sent = pair.theirs === null ? fields : changesFor(pair, one)
  const missed = sent.filter((field) => !isSame(field, one, after))
  const isAsBefore = before !== undefined && missed.every((field) => isSame(field, before, after))
  const tries = missed.length === 0 ? 0 : triesAfter(pair, isAsBefore)
  const again = tries < TRIES ? missed : []
  const took = fields.filter((field) => !again.includes(field))

  return {
    ...pair,
    tries: again.length === 0 ? 0 : tries,
    seen: took.length === fields.length ? one.seq : pair.seen,
    ours: { ...pair.ours, ...only(after, sent), ...only(one, took) },
    theirs: { ...(pair.theirs ?? faceOf(after)), ...only(after, sent) },
  }
}

const notThere = (pair: Pair): Pair =>
  pair.theirs === null ? { ...pair, tries: Math.min(pair.tries + 1, TRIES_IN_ALL) } : pair

export const settle = (
  agreed: Agreed,
  {
    ours,
    before,
    after,
    seen,
    read_at,
  }: {
    ours: readonly Ours[]
    before: readonly Theirs[]
    after: readonly Theirs[]
    seen: number
    read_at: string
  },
): Agreed => {
  const [items, earlier, rows] = [byId(ours), byId(before), byId(after)]

  return {
    ...agreed,
    seen,
    read_at: agreed.held === null ? read_at : agreed.read_at,
    leaving: agreed.held === null ? agreed.leaving.filter((id) => rows.has(id)) : agreed.leaving,
    pairs: agreed.pairs.map((pair) => {
      const [one, row] = [items.get(pair.item_id), rows.get(pair.row_id)]
      if (one === undefined) return pair

      return row === undefined ? notThere(pair) : settled(pair, one, earlier.get(row.id), row)
    }),
  }
}

export const notPlacedIn = ({ pairs }: Agreed, rows: readonly IcaRow[] = []): string[] => {
  if (!rows.some(({ is_placed }) => is_placed === true)) return []
  const unknown = new Set(
    rows.filter(({ is_placed, is_ticked }) => is_placed === false && !is_ticked).map(({ id }) => id),
  )

  return pairs.filter(({ row_id }) => unknown.has(row_id)).map(({ item_id }) => item_id)
}

export const howItStands = (
  { pairs, leaving, held }: Agreed,
  { ours, theirs }: { ours: readonly Ours[]; theirs: readonly Theirs[] },
): { is_in_step: boolean; has_more: boolean } => {
  const [items, rows] = [byId(ours), byId(theirs)]
  const standing = pairs.map((pair) => {
    const one = items.get(pair.item_id)
    const is_in_step =
      one !== undefined && pair.theirs !== null && rows.has(pair.row_id) && changesFor(pair, one).length === 0

    return { is_in_step, has_more: !is_in_step && !(one !== undefined && isResting(pair, one)) }
  })
  const is_waiting = held !== null || leaving.length > 0

  return {
    is_in_step: !is_waiting && standing.every((one) => one.is_in_step),
    has_more: is_waiting || standing.some((one) => one.has_more),
  }
}
