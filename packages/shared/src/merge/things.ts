import type { FormerName, Item, LangName, Stock, Thing, Touch } from '../types.ts'
import type { Made } from './held.ts'
import type { ItemWrite } from './items.ts'
import type { Count } from './stock.ts'

import { isFormerName, isSameName, nameKey, namesBeside } from '../names.ts'
import {
  compareTimes,
  hasId,
  isInForce,
  isTakenByOther,
  knows,
  mayWrite,
  removalOf,
  touchOf,
  usedUpIn,
  withCounts,
  withKept,
  withoutPlace,
  withPlaceKept,
  withRemoval,
  withTouch,
} from './held.ts'
import { withComment, withoutComment } from './items.ts'
import { count, emptied, emptyStock, isThere, putIn, setSpot, withAmounts } from './stock.ts'

type Place = string | null

export type ThingDetails = Partial<
  Pick<
    Thing,
    | 'name'
    | 'other_names'
    | 'note'
    | 'section_id'
    | 'usual_place_id'
    | 'skips_pantry'
    | 'always_at_home'
    | 'grams_per_dl'
  >
> & { lang_names?: readonly LangName[] }

type WrittenDetails = Partial<
  Record<'name' | 'note' | 'section_id', string | undefined> &
    Record<'skips_pantry' | 'always_at_home', boolean | undefined> & {
      other_names: string[] | undefined
      lang_names: LangName[] | undefined
      grams_per_dl: number | undefined
    }
>

export const detailsToWrite = ({ section_id, grams_per_dl, ...others }: WrittenDetails): ThingDetails => {
  const { name, other_names, lang_names, note, skips_pantry, always_at_home } = others

  return {
    ...(name === undefined ? {} : { name }),
    ...(other_names === undefined ? {} : { other_names }),
    ...(lang_names === undefined ? {} : { lang_names }),
    ...(note === undefined ? {} : { note }),
    ...(section_id === undefined ? {} : { section_id: section_id === '' ? null : section_id }),
    ...(skips_pantry === undefined ? {} : { skips_pantry }),
    ...(always_at_home === undefined ? {} : { always_at_home }),
    ...(grams_per_dl === undefined ? {} : { grams_per_dl: grams_per_dl === 0 ? null : grams_per_dl }),
  }
}

export interface AddedThing {
  did: 'added'
  id: string
  name: string
  details: Omit<ThingDetails, 'name' | 'usual_place_id'>
}

export type ThingDeed =
  | AddedThing
  | { did: 'details'; details: ThingDetails }
  | ({ did: 'counted'; place_id: Place; spot?: string } & Count)
  | {
      did: 'put_away'
      place_id: Place
      added_id: string
      amount: number | null
      unit: string | null
      spot?: string
    }
  | {
      did: 'moved'
      from_place_id: Place
      to_place_id: Place
      added_id: string
      amount: number | null
      unit: string | null
      spot?: string
    }
  | { did: 'spot'; place_id: Place; spot: string }
  | { did: 'used_up' | 'kept_there'; place_id: Place }
  | { did: 'commented'; comment_id: string; text: string }
  | { did: 'comment_deleted'; comment_id: string }
  | { did: 'kept' | 'removed' | 'restored' }
  | { did: 'place_removed'; place_id: string; added_id: string }

const stockIn = (thing: Thing, place_id: Place): Stock =>
  thing.stock.find((stock) => stock.place_id === place_id) ?? emptyStock(place_id)

const keyOf = ({ place_id }: Stock): string => place_id ?? ''

const withStock = (thing: Thing, stock: Stock): Thing => ({
  ...thing,
  stock: [...thing.stock.filter(({ place_id }) => place_id !== stock.place_id), stock].toSorted(
    (one, other) => (keyOf(one) < keyOf(other) ? -1 : 1),
  ),
})

export const withLevels = (thing: Thing): Thing => ({
  ...thing,
  stock: thing.stock.map((stock) =>
    withAmounts({ ...stock, used_up: usedUpIn(thing, stock.place_id) }, thing.grams_per_dl),
  ),
})

const withStockCounts = (thing: Thing): Thing =>
  withCounts(thing, (place_id) => stockIn(thing, place_id).counted_at)

const touchPlace = (thing: Thing, made: Made, touch: Touch): Thing => {
  const touched = withTouch(thing, made, touch)
  const over = thing.removals.filter(
    (removal) => removal.did === 'used_up' && !touched.removals.includes(removal),
  )
  if (over.length === 0) return touched

  return withStock(touched, over.reduce(emptied, stockIn(touched, touch.place_id)))
}

export const withNames = (thing: Thing, names: readonly string[]): string[] => {
  const known = new Set([thing.name, ...thing.other_names].map(nameKey))
  const added = new Map(names.map((name) => [nameKey(name), name]))

  return [...thing.other_names, ...[...added].flatMap(([key, name]) => (known.has(key) ? [] : [name]))]
}

const withLangName = (thing: Thing, { lang, name }: LangName): Thing => {
  const others = (thing.lang_names ?? []).filter((one) => one.lang !== lang)

  return {
    ...thing,
    lang_names: (name === '' ? others : [...others, { lang, name }]).toSorted((one, other) =>
      one.lang < other.lang ? -1 : 1,
    ),
  }
}

const nameFor = ({ lang_names = [] }: Thing, lang: string): string =>
  lang_names.find((one) => one.lang === lang)?.name ?? ''

export const langNameField = ({ lang }: Pick<LangName, 'lang'>): string => `lang_names.${lang}`

export const withFormerNames = (thing: Thing, names: readonly FormerName[]): Thing => {
  const isNow = ({ lang, name }: FormerName) =>
    isSameName(name, lang === undefined ? thing.name : nameFor(thing, lang))
  const textOf = ({ lang, name }: FormerName) => `${lang ?? ''} ${nameKey(name)}`
  const orderOf = (one: FormerName) => `${textOf(one)} ${one.name}`
  const former = [...(thing.former_names ?? []), ...names]
    .filter((one) => one.name !== '' && !isNow(one))
    .toSorted((one, other) => (orderOf(one) < orderOf(other) ? -1 : 1))

  return { ...thing, former_names: [...new Map(former.map((one) => [textOf(one), one])).values()] }
}

const wasCalledThen = ({ former_names = [], written, touches }: Thing, name: string, made: Made): boolean =>
  former_names
    .filter((one) => isSameName(one.name, name))
    .flatMap(({ lang }) => written[lang === undefined ? 'name' : langNameField({ lang })] ?? [])
    .some(
      (changed_at) =>
        compareTimes(changed_at, made.at) > 0 ||
        touches.some((touch) => touch.did === 'details' && !knows(made, touch)),
    )

const writeLangName =
  (before: Thing, made: Made) =>
  (thing: Thing, named: LangName): Thing =>
    mayWrite(before, made, langNameField(named), named.name, nameFor(before, named.lang))
      ? { ...withLangName(thing, named), written: { ...thing.written, [langNameField(named)]: made.at } }
      : thing

const writeField = <Field extends Exclude<keyof ThingDetails, 'lang_names'>>(
  thing: Thing,
  before: Thing,
  made: Made,
  field: Field,
  value: ThingDetails[Field],
): Thing =>
  value !== undefined && mayWrite(before, made, field, value, before[field])
    ? { ...thing, [field]: value, written: { ...thing.written, [field]: made.at } }
    : thing

const write = (thing: Thing, made: Made, details: ThingDetails): Thing => {
  const fields = [
    'name',
    'other_names',
    'note',
    'section_id',
    'usual_place_id',
    'skips_pantry',
    'always_at_home',
    'grams_per_dl',
  ] as const

  const { name = thing.name, lang_names = [] } = details
  const written = fields.reduce((one, field) => writeField(one, thing, made, field, details[field]), thing)

  return withFormerNames(lang_names.reduce(writeLangName(thing, made), written), [
    { name: thing.name },
    { name },
    ...lang_names.flatMap((named) => [{ ...named, name: nameFor(thing, named.lang) }, named]),
  ])
}

const addAgain = (thing: Thing, made: Made, { id, name, details }: AddedThing): Thing => {
  const { note, section_id, grams_per_dl, skips_pantry, always_at_home, lang_names = [] } = details
  const isUnwritten = (field: string) => thing.written[field] === undefined
  const isNew = (named: LangName) => isUnwritten(langNameField(named)) && nameFor(thing, named.lang) === ''
  const known_already = lang_names.filter(
    (named) => !isNew(named) && !isSameName(named.name, nameFor(thing, named.lang)),
  )
  const filled = {
    ...lang_names.filter(isNew).reduce(withLangName, thing),
    also_ids: hasId(thing, id) ? thing.also_ids : [...thing.also_ids, id].toSorted(),
    other_names: withNames(thing, [name, ...namesBeside({ ...details, lang_names: known_already })]),
    note: isUnwritten('note') ? thing.note || (note ?? '') : thing.note,
    section_id: isUnwritten('section_id') ? (thing.section_id ?? section_id ?? null) : thing.section_id,
    grams_per_dl: isUnwritten('grams_per_dl')
      ? (thing.grams_per_dl ?? grams_per_dl ?? null)
      : thing.grams_per_dl,
  }

  return withTouch(write(filled, made, { skips_pantry, always_at_home }), made, touchOf(made, 'added'))
}

const putAway = (thing: Thing, made: Made, deed: ThingDeed & { did: 'put_away' }): Thing => {
  const { place_id, added_id, amount, unit, spot } = deed
  const { by, at } = made
  const touched = touchPlace(thing, made, touchOf(made, 'put_away', { place_id, amount, unit }))
  const stock = putIn(stockIn(touched, place_id), made, thing.seq, { id: added_id, by, at, amount, unit })
  const stocked = withStock(touched, setSpot(stock, made, thing.seq, spot))

  return place_id === null ? stocked : write(stocked, made, { usual_place_id: place_id })
}

const moveAll = (from: Stock, to: Stock, made: Made, seq: number, added_id: string): [Stock, Stock] => {
  const { by, at } = made
  const emptyFrom = count(from, made, seq, { level: 'out', amount: null, unit: null })
  if (from.level === 'plenty') {
    return [emptyFrom, count(to, made, seq, { level: 'plenty', amount: null, unit: null })]
  }
  if (from.level === 'not_counted' && isThere(from) && !isThere(to)) {
    return [emptyFrom, count(to, made, seq, { level: 'not_counted', amount: null, unit: null })]
  }
  if (from.level !== 'some') return [emptyFrom, to]

  const moved = from.amounts.length === 0 ? [{ amount: null, unit: null }] : from.amounts

  return [
    emptyFrom,
    moved.reduce(
      (stock, { amount, unit }, at_index) =>
        putIn(stock, made, seq, { id: `${added_id}-${at_index}`, by, at, amount, unit }),
      to,
    ),
  ]
}

const moveStock = (thing: Thing, made: Made, deed: ThingDeed & { did: 'moved' }): Thing => {
  const { from_place_id, to_place_id, added_id, amount, unit, spot } = deed
  const { by, at } = made
  const from = stockIn(withLevels(thing), from_place_id)
  const to = stockIn(thing, to_place_id)
  const [left, there] =
    amount === null
      ? moveAll(from, to, made, thing.seq, added_id)
      : [
          putIn(from, made, thing.seq, { id: `${added_id}-out`, by, at, amount: -amount, unit }),
          putIn(to, made, thing.seq, { id: `${added_id}-in`, by, at, amount, unit }),
        ]

  return withStock(withStock(thing, left), setSpot(there, made, thing.seq, spot))
}

const move = (thing: Thing, made: Made, deed: ThingDeed & { did: 'moved' }): Thing => {
  const { from_place_id, to_place_id, amount, unit } = deed
  if (from_place_id === to_place_id) return thing

  const touched = [from_place_id, to_place_id].reduce(
    (one, place_id) => touchPlace(one, made, touchOf(made, 'moved', { place_id, amount, unit })),
    thing,
  )

  return moveStock(touched, made, deed)
}

const removePlace = (thing: Thing, made: Made, deed: ThingDeed & { did: 'place_removed' }): Thing => {
  const { place_id, added_id } = deed
  const moved = thing.stock.some((stock) => stock.place_id === place_id)
    ? moveStock(thing, made, {
        did: 'moved',
        from_place_id: place_id,
        to_place_id: null,
        added_id,
        amount: null,
        unit: null,
      })
    : thing

  return {
    ...withoutPlace(moved, place_id),
    stock: moved.stock.filter((stock) => stock.place_id !== place_id),
    usual_place_id: moved.usual_place_id === place_id ? null : moved.usual_place_id,
  }
}

const keepThere = (thing: Thing, made: Made, place_id: Place): Thing => {
  const kept = withPlaceKept(thing, made, place_id)
  const used_up = usedUpIn(thing, place_id)
  const isMarked = thing.removals.some(
    (removal) =>
      removal.did === 'used_up' &&
      removal.place_id === place_id &&
      removal.seq <= made.seen &&
      !isInForce(thing, removal),
  )
  if (used_up === null || !isMarked || kept.removals.includes(used_up)) return kept

  return withStock(kept, emptied(stockIn(kept, place_id), used_up))
}

type DeedInPlace = ThingDeed & {
  did: 'counted' | 'put_away' | 'moved' | 'spot' | 'used_up' | 'kept_there' | 'place_removed'
}

const changeInPlace = (thing: Thing, made: Made, deed: DeedInPlace): Thing => {
  switch (deed.did) {
    case 'counted': {
      const { place_id, amount, unit, spot } = deed
      const touched = touchPlace(thing, made, touchOf(made, 'counted', { place_id, amount, unit }))
      const counted = count(stockIn(touched, place_id), made, thing.seq, deed)

      return withStock(touched, setSpot(counted, made, thing.seq, spot))
    }
    case 'put_away':
      return putAway(thing, made, deed)
    case 'moved':
      return move(thing, made, deed)
    case 'spot':
      return withTouch(
        withStock(thing, setSpot(stockIn(thing, deed.place_id), made, thing.seq, deed.spot)),
        made,
        touchOf(made, 'details', { text: null }),
      )
    case 'used_up':
      return withRemoval(
        withStock(thing, stockIn(thing, deed.place_id)),
        removalOf(made, 'used_up', deed.place_id),
      )
    case 'kept_there':
      return keepThere(thing, made, deed.place_id)
    case 'place_removed':
      return removePlace(thing, made, deed)
  }
}

const change = (thing: Thing, made: Made, deed: ThingDeed): Thing => {
  switch (deed.did) {
    case 'added':
      return addAgain(thing, made, deed)
    case 'details':
      return withTouch(
        write(thing, made, deed.details),
        made,
        touchOf(made, 'details', { text: deed.details.name ?? null }),
      )
    case 'commented':
      return withTouch(
        { ...thing, comments: withComment(thing.comments, made, deed) },
        made,
        touchOf(made, 'commented', { text: deed.text }),
      )
    case 'comment_deleted':
      return withoutComment(thing, deed.comment_id)
    case 'kept':
      return withKept(thing, made)
    case 'restored':
      return withTouch(thing, made, touchOf(made, 'restored'))
    case 'removed':
      return withRemoval(thing, removalOf(made, 'removed'))
    default:
      return changeInPlace(thing, made, deed)
  }
}

export const mergeThing = (thing: Thing, made: Made, deed: ThingDeed): Thing => ({
  ...withLevels(withStockCounts(change(thing, made, deed))),
  seq: made.seq,
})

export const newThing = (
  household_id: string,
  made: Made,
  { id, name, lang_names = [], ...details }: { id: string; name: string } & ThingDetails,
): Thing => {
  const thing: Thing = {
    id,
    household_id,
    seq: made.seq,
    name,
    other_names: [],
    lang_names: [],
    former_names: [],
    note: '',
    skips_pantry: false,
    always_at_home: false,
    grams_per_dl: null,
    ...details,
    section_id: details.section_id ?? null,
    usual_place_id: details.usual_place_id ?? null,
    stock: [],
    comments: [],
    kept: null,
    removed: null,
    also_ids: [],
    touches: [touchOf(made, 'added')],
    removals: [],
    written: Object.fromEntries(
      (['skips_pantry', 'always_at_home'] as const)
        .filter((field) => details[field] !== undefined)
        .map((field) => [field, made.at]),
    ),
  }

  return lang_names.reduce(withLangName, thing)
}

type NewNames = Pick<AddedThing, 'id' | 'name'> & {
  details?: Pick<ThingDetails, 'other_names' | 'lang_names'>
}

export const thingToAddTo = (
  things: readonly Thing[],
  made: Made,
  { id, name, details }: NewNames,
): Thing | undefined => {
  const key = nameKey(name)
  const others = new Set(namesBeside(details ?? {}).map(nameKey))
  const inOrder = things.toSorted((one, other) => (one.id < other.id ? -1 : 1))
  const same = [
    ...inOrder.filter((thing) => nameKey(thing.name) === key),
    ...inOrder.filter((thing) => namesBeside(thing).some((other) => nameKey(other) === key)),
    ...inOrder.filter((thing) => others.has(nameKey(thing.name))),
  ]

  return (
    inOrder.find((thing) => hasId(thing, id)) ??
    same.find(({ removed }) => removed === null) ??
    same.find((thing) => isTakenByOther(thing, made))
  )
}

export const isNamedIn = (deed: ItemWrite['deed'], { name }: Pick<Item, 'name'>): boolean =>
  deed.did === 'details' && deed.name !== undefined && isSameName(deed.name, name)

export const thingIdAfter = (
  { before, after, deed, made }: { before: Item; after: Item; deed: ItemWrite['deed']; made: Made },
  { known, named }: { known: Thing | undefined; named: string | null },
): string | null => {
  const { name, thing_id, parts } = after
  const isReplaced = known !== undefined && isFormerName(known, name)
  if (isSameName(before.name, name) && !(isReplaced && isNamedIn(deed, after))) return thing_id
  const isStillIt =
    parts.some(({ kind }) => kind === 'need') || (known !== undefined && wasCalledThen(known, name, made))

  return named ?? (isStillIt ? thing_id : null)
}

export const thingToPutIn = (
  things: readonly Thing[],
  made: Made,
  { id, thing_id, name }: Pick<Item, 'id' | 'thing_id' | 'name'>,
): Thing | undefined => {
  const own = things.find((thing) => thing_id !== null && hasId(thing, thing_id))

  return own !== undefined && (own.removed === null || isTakenByOther(own, made))
    ? own
    : thingToAddTo(things, made, { id, name })
}
