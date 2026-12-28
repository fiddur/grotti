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
  held_since: string | null
  gone_since: string | null
}

export type Step =
  | { do: 'change'; item_id: string; seen: number; to: Partial<Face> }
  | { do: 'take_off'; item_id: string; seen: number }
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

export const NOTHING_AGREED: Agreed = { pairs: [], leaving: [], seen: 0, held_since: null, gone_since: null }

const LONGEST_NAME = 200
const LONGEST_UNIT = 40
const MOST = 1_000_000
const PIECES = 'st'
const MANY = 5
const HOLD = 3 * 60 * 1000
const TRIES = 3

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

export const oursOf = ({ id, seq, name, to_buy, ticks }: Item): Ours => ({
  id,
  seq,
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
}

export const theirsOf = (row: IcaRow): Theirs | undefined => {
  const { id, amount, unit, is_ticked } = row
  const written = row.name.normalize('NFC').trim().replaceAll(/\s+/g, ' ')
  if (written === '') return undefined
  const quantity = quantityIn(amount, unit)
  const read = quantity === null ? readItem(written) : { name: written, amount: null, unit: null }

  return {
    id,
    name: read.name.slice(0, LONGEST_NAME).trim(),
    quantity: quantity ?? quantityIn(read.amount, read.unit),
    is_ticked,
  }
}

export const rowWith = (
  row: IcaRow,
  { name, quantity, is_ticked = row.is_ticked }: Partial<Face>,
): IcaRow => ({
  id: row.id,
  is_ticked,
  ...(quantity === undefined
    ? { name: name ?? row.name, amount: row.amount, unit: row.unit }
    : {
        name: name ?? theirsOf(row)?.name ?? row.name,
        amount: quantity?.amount ?? null,
        unit: quantity?.unit ?? null,
      }),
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

interface Taken {
  pair: Pair
  steps: Step[]
}

const takeChanges = (pair: Pair, ours: Ours | undefined, row: Theirs): Taken => {
  const { item_id, seen } = pair
  const known = pair.theirs ?? pair.ours
  const changed = fields.filter((field) => !isSame(field, known, row))
  const wanted = changed.filter((field) =>
    ours === undefined
      ? field !== 'is_ticked' && !row.is_ticked
      : isSame(field, ours, pair.ours) && !isSame(field, ours, row),
  )
  const agreed = { ...pair.ours, ...only(row, wanted) }

  return {
    pair: { ...pair, ours: agreed, theirs: faceOf(row) },
    steps: wanted.length === 0 ? [] : [{ do: 'change', item_id, seen, to: only(row, wanted) }],
  }
}

const isManyAtOnce = (gone: readonly Pair[], pairs: readonly Pair[]): boolean => {
  const left = ({ theirs }: Pair): boolean => theirs !== null && !theirs.is_ticked
  const [missing, all] = [gone.filter(left).length, pairs.filter(left).length]

  return missing >= MANY && missing * 2 >= all
}

const isHeld = (since: string, now: Date): boolean => now.getTime() - Date.parse(since) < HOLD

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

export const takeIn = (
  { pairs, leaving, seen, held_since }: Agreed,
  { ours, theirs, now }: { ours: readonly Ours[]; theirs: readonly Theirs[]; now: Date },
): { agreed: Agreed; steps: Step[] } => {
  const [items, rows] = [byId(ours), byId(theirs)]
  const gone = pairs.filter(({ row_id, theirs: before }) => before !== null && !rows.has(row_id))
  const since = isManyAtOnce(gone, pairs) ? (held_since ?? now.toISOString()) : null
  const waits = since !== null && isHeld(since, now)

  const known = pairs.flatMap((pair): Taken[] => {
    const row = rows.get(pair.row_id)
    if (row !== undefined) return [takeChanges(pair, items.get(pair.item_id), row)]
    if (pair.theirs === null || waits) return [{ pair, steps: [] }]

    return []
  })
  const taken_off = waits
    ? []
    : gone.map(({ item_id, seen: known_to }): Step => ({ do: 'take_off', item_id, seen: known_to }))

  const [paired_items, paired_rows] = [
    new Set(pairs.map(({ item_id }) => item_id)),
    new Set([...pairs.map(({ row_id }) => row_id), ...leaving]),
  ]
  const free = ours.filter(({ id, is_ticked }) => !paired_items.has(id) && !is_ticked)
  const fresh = theirs.filter(({ id, is_ticked }) => !paired_rows.has(id) && !is_ticked)
  const { met, added } = fresh.reduce<{ met: Taken[]; added: Step[] }>(
    (so_far, row) => {
      const used = new Set(so_far.met.map(({ pair }) => pair.item_id))
      const like = free.find(({ id, name }) => !used.has(id) && nameKey(name) === nameKey(row.name))

      return like === undefined
        ? { ...so_far, added: [...so_far.added, { do: 'add', row }] }
        : { ...so_far, met: [...so_far.met, pairWith(like, row)] }
    },
    { met: [], added: [] },
  )

  return {
    agreed: {
      pairs: [...known, ...met].map(({ pair }) => pair),
      leaving,
      seen,
      held_since: waits ? since : null,
      gone_since: null,
    },
    steps: [...[...known, ...met].flatMap(({ steps }) => steps), ...taken_off, ...added],
  }
}

export const withAdded = (agreed: Agreed, row: Theirs, item_id: string): Agreed =>
  agreed.pairs.some((pair) => pair.item_id === item_id)
    ? { ...agreed, leaving: [...agreed.leaving, row.id] }
    : {
        ...agreed,
        pairs: [
          ...agreed.pairs,
          { item_id, row_id: row.id, seen: agreed.seen, ours: faceOf(row), theirs: faceOf(row), tries: 0 },
        ],
      }

const changesFor = ({ ours, theirs }: Pair, now: Ours): Field[] =>
  theirs === null ? [] : fields.filter((field) => !isSame(field, now, ours) && !isSame(field, now, theirs))

const newRowId = (): string => newId().toUpperCase()

const losesAmount = (pair: Pair, now: Ours): boolean =>
  now.quantity === null && changesFor(pair, now).includes('quantity')

export const sendOut = (
  before: Agreed,
  { ours, theirs }: { ours: readonly Ours[]; theirs: readonly Theirs[] },
): { agreed: Agreed; sending: Sending } => {
  const [items, rows] = [byId(ours), byId(theirs)]
  const held = before.pairs.flatMap((pair) => {
    const one = items.get(pair.item_id)

    return one === undefined ? [] : [{ pair, one }]
  })
  const replaced = held.filter(({ pair, one }) => losesAmount(pair, one)).map(({ pair }) => pair.row_id)
  const kept = held.map(({ pair, one }) =>
    replaced.includes(pair.row_id)
      ? { ...pair, row_id: newRowId(), ours: faceOf(one), theirs: null, tries: 0 }
      : pair,
  )
  const dropped = before.pairs.filter(({ item_id }) => !items.has(item_id)).map(({ row_id }) => row_id)
  const paired = new Set(kept.map(({ item_id }) => item_id))
  const fresh = ours
    .filter(({ id, is_ticked }) => !paired.has(id) && !is_ticked)
    .map((one): Pair => {
      return {
        item_id: one.id,
        row_id: newRowId(),
        seen: one.seq,
        ours: faceOf(one),
        theirs: null,
        tries: 0,
      }
    })
  const pairs = [...kept, ...fresh]
  const leaving = [...new Set([...before.leaving, ...dropped, ...replaced])]

  return {
    agreed: { ...before, pairs, leaving },
    sending: {
      created: pairs.flatMap(({ item_id, row_id, theirs: known }) => {
        const one = items.get(item_id)

        return one === undefined || known !== null ? [] : [{ id: row_id, ...faceOf(one) }]
      }),
      changed: kept.flatMap((pair) => {
        const one = items.get(pair.item_id)
        const changed = one === undefined || !rows.has(pair.row_id) ? [] : changesFor(pair, one)

        return one === undefined || changed.length === 0 ? [] : [{ id: pair.row_id, to: only(one, changed) }]
      }),
      deleted: leaving.filter((id) => rows.has(id)),
    },
  }
}

export const isNothing = ({ created, changed, deleted }: Sending): boolean =>
  created.length + changed.length + deleted.length === 0

const settled = (pair: Pair, one: Ours, before: Theirs | undefined, after: Theirs): Pair => {
  const sent = pair.theirs === null ? fields : changesFor(pair, one)
  const missed = sent.filter((field) => !isSame(field, one, after))
  const isAsBefore = before !== undefined && missed.every((field) => isSame(field, before, after))
  const tries = missed.length === 0 ? 0 : isAsBefore ? pair.tries + 1 : 1
  const again = tries < TRIES ? missed : []
  const took = fields.filter((field) => !again.includes(field))

  return {
    ...pair,
    tries: again.length === 0 ? 0 : tries,
    seen: took.length === fields.length ? one.seq : pair.seen,
    ours: { ...(pair.theirs === null ? faceOf(after) : pair.ours), ...only(one, took) },
    theirs: { ...(pair.theirs ?? faceOf(after)), ...only(after, sent) },
  }
}

export const settle = (
  agreed: Agreed,
  {
    ours,
    before,
    after,
    seen,
  }: { ours: readonly Ours[]; before: readonly Theirs[]; after: readonly Theirs[]; seen: number },
): Agreed => {
  const [items, earlier, rows] = [byId(ours), byId(before), byId(after)]

  return {
    ...agreed,
    seen,
    leaving: agreed.leaving.filter((id) => rows.has(id)),
    pairs: agreed.pairs.map((pair) => {
      const [one, row] = [items.get(pair.item_id), rows.get(pair.row_id)]

      return one === undefined || row === undefined ? pair : settled(pair, one, earlier.get(row.id), row)
    }),
  }
}

export const isInStep = (
  { pairs, leaving, held_since }: Agreed,
  { ours, theirs }: { ours: readonly Ours[]; theirs: readonly Theirs[] },
): boolean => {
  const [items, rows] = [byId(ours), byId(theirs)]

  return (
    held_since === null &&
    leaving.length === 0 &&
    pairs.every((pair) => {
      const one = items.get(pair.item_id)

      return (
        one !== undefined &&
        rows.has(pair.row_id) &&
        pair.theirs !== null &&
        changesFor(pair, one).length === 0
      )
    })
  )
}
