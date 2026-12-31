import type {
  AddedItem,
  AddedThing,
  Change,
  Comment,
  Deed,
  Item,
  ItemWrite,
  Made,
  Thing,
  ThingDeed,
  ThingDetails,
} from '@grotti/shared'

import {
  isNamedIn,
  isSameName,
  mergeItem,
  mergeThing,
  namesBeside,
  newThing,
  thingIdAfter,
  thingToAddTo,
  thingToPutIn,
} from '@grotti/shared'
import { and, eq, gt, inArray, max } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { AuthorRow } from './authors.ts'
import type { NewChange } from './changes.ts'
import type { PartExtras } from './items.ts'

import { change, comment, item, itemAlias, itemPart, label, place, section, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { isOutsider, listSeenOrDeleted } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { lastSeq, logChange, NOTHING } from './changes.ts'
import { itemIdsLike, itemIdsNamed, moveItemInto, readItems, saveItem } from './items.ts'
import {
  changeHalfOfItem,
  changeHalfOfThing,
  itemGoneForAdded,
  joinsSeen,
  noteJoinedItems,
  noteJoinedThings,
  thingGoneFor,
  thingGoneForAdded,
} from './joined.ts'
import { joinedItem, joinedThing } from './joining.ts'
import { tellAboutKept } from './kept.ts'
import { dropNotices } from './notices.ts'
import { moveThingInto, readThings, saveThing, thingIdOf, thingIdsLike, thingNamed } from './things.ts'
import { changingToBuy } from './to-buy.ts'

interface About {
  kind: 'item' | 'thing'
  id: string
  list_id: string | null
  household_id: string | null
}

export const afterWhatWasSeen = (
  db: Database,
  { made: { at, seen }, now }: SignedInCall,
  by: AuthorRow,
): string => {
  const upTo = seen === 'everything' ? lastSeq(db) : seen
  const last = db.select({ at: change.at }).from(change).where(eq(change.seq, upTo)).get()

  if (last === undefined || last.at < at) return at

  const own = db
    .select({ at: max(change.made_at) })
    .from(change)
    .where(and(eq(change.by, by.id), gt(change.seq, upTo)))
    .get()
  const latest = Math.max(Date.parse(last.at), Date.parse(own?.at ?? last.at))

  return new Date(Math.min(latest + 1, now.getTime())).toISOString()
}

const whatWasSeen = (seen: SignedInCall['made']['seen'], seq: number): number => {
  if (seen === 'everything') return seq
  const isFromBeforeARestore = seen >= seq

  return isFromBeforeARestore ? 0 : seen
}

const startChange = (
  db: Database,
  call: SignedInCall,
  by: AuthorRow,
  { id, ...about }: About,
  logged: Logged,
): Made => {
  const { seen } = call.made
  const at = afterWhatWasSeen(db, call, by)
  const seq = logChange(db, {
    ...about,
    object_id: id,
    at: call.now.toISOString(),
    made_at: at,
    by: by.id,
    ...logged,
  })

  return { seq, seen: whatWasSeen(seen, seq), by: asAuthor(by), at }
}

type AnyDeed = ItemWrite['deed'] | ThingDeed

type Logged = Pick<NewChange, 'did' | 'amount' | 'unit' | 'text' | 'place_id'>

const whatWasAdded = (deed: AddedItem | AddedThing): Logged => {
  if ('details' in deed) return { did: 'added', text: deed.name }

  const { kind, amount, unit, label: text } = deed.part

  return { did: kind === 'need' ? 'needs' : 'added', amount, unit, text }
}

type QuietDeed = AnyDeed & { did: 'comment_deleted' | 'put_off' | 'brought_back' }

const isQuiet = (deed: AnyDeed): deed is QuietDeed =>
  deed.did === 'comment_deleted' || deed.did === 'put_off' || deed.did === 'brought_back'

type PlainDeed = Exclude<AnyDeed['did'], QuietDeed['did'] | 'spot'>

const loggedAs = (did: PlainDeed): Deed => {
  if (did === 'place_removed') return 'moved'

  return did === 'not_needed' ? 'needs' : did
}

const whatWasDone = (deed: AnyDeed): Logged => {
  if (isQuiet(deed)) return {}

  switch (deed.did) {
    case 'added':
      return whatWasAdded(deed)
    case 'amount':
      return { did: 'amount', amount: deed.amount, unit: deed.unit }
    case 'details':
      return { did: 'details', text: ('details' in deed ? deed.details.name : deed.name) ?? null }
    case 'commented':
      return { did: 'commented', text: deed.text }
    case 'counted':
      return { did: 'counted', amount: deed.amount, unit: deed.unit, place_id: deed.place_id }
    case 'put_away':
      return 'place_id' in deed
        ? { did: 'put_away', amount: deed.amount, unit: deed.unit, place_id: deed.place_id }
        : { did: 'put_away' }
    case 'moved':
      return { did: 'moved', amount: deed.amount, unit: deed.unit, place_id: deed.to_place_id }
    case 'used_up':
    case 'kept_there':
      return { did: deed.did, place_id: deed.place_id }
    case 'spot':
      return { did: 'details', place_id: deed.place_id }
    default:
      return { did: loggedAs(deed.did) }
  }
}

const finishChange = (call: SignedInCall, made: Made, about: About) => ({
  seq: made.seq,
  at: call.now.toISOString(),
  by: made.by,
  ...about,
  ...NOTHING,
})

const idIsTaken = () => refused('bad_request', 'The id is already used for something else')

const checkCommentId = (db: Database, id: string): void => {
  if (db.select().from(comment).where(eq(comment.id, id)).get() !== undefined) throw idIsTaken()
}

const checkPartId = (db: Database, id: string): void => {
  if (db.select().from(itemPart).where(eq(itemPart.id, id)).get() !== undefined) throw idIsTaken()
}

const checkItemId = (db: Database, list_id: string, id: string): void => {
  const own = db.select({ list_id: item.list_id }).from(item).where(eq(item.id, id)).get()
  const other = db
    .select({ list_id: item.list_id })
    .from(itemAlias)
    .innerJoin(item, eq(item.id, itemAlias.item_id))
    .where(eq(itemAlias.id, id))
    .get()
  if ([own, other].some((found) => found !== undefined && found.list_id !== list_id)) throw idIsTaken()
}

const checkNeedIds = (db: Database, item_id: string, parts: readonly { id: string }[]): void => {
  const ids = parts.map(({ id }) => id)
  const taken = db.select().from(itemPart).where(inArray(itemPart.id, ids)).all()
  if (taken.some((part) => part.item_id !== item_id || part.kind !== 'need')) throw idIsTaken()
}

const forgetComment = (db: Database, comments: readonly Comment[], id: string): void => {
  const deleted = comments.find((one) => one.id === id)
  if (deleted !== undefined) {
    db.update(change).set({ text: null }).where(eq(change.seq, deleted.seq)).run()
  }
}

type InHousehold = typeof label | typeof place | typeof section | typeof thing

const isIn = (db: Database, household_id: string | null, table: InHousehold, id: string): boolean =>
  household_id !== null &&
  db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, id), eq(table.household_id, household_id)))
    .get() !== undefined

const checkedIn = (db: Database, { made }: SignedInCall, household_id: string | null) => {
  const has = (table: InHousehold, id: string | null) => id === null || isIn(db, household_id, table, id)

  return {
    orRefused: (table: InHousehold, id: string | null): string | null => {
      if (!has(table, id)) throw refused('not_found')

      return id
    },
    orNone: (table: InHousehold, id: string | null): string | null => {
      if (has(table, id)) return id
      if (made.seen === 'everything') throw refused('not_found')

      return null
    },
    orLeftOut: (table: InHousehold, id: string | null | undefined): string | null | undefined => {
      if (id === undefined || has(table, id)) return id
      if (made.seen === 'everything') throw refused('not_found')

      return undefined
    },
    withoutUnknown: (table: InHousehold, ids: readonly string[] | undefined): string[] | undefined => {
      const known = ids?.filter((id) => has(table, id))
      if (known?.length !== ids?.length && made.seen === 'everything') throw refused('not_found')

      return known
    },
  }
}

type Checked = ReturnType<typeof checkedIn>

const withDetailsChecked = <Details extends ThingDetails>(
  details: Details,
  { orLeftOut }: Checked,
): Details => ({
  ...details,
  section_id: orLeftOut(section, details.section_id),
  usual_place_id: orLeftOut(place, details.usual_place_id),
})

const itemWriteChecked = (db: Database, wanted: ItemWrite, checked: Checked): ItemWrite => {
  if (wanted.item_id === undefined) {
    const { section_id, thing_id: given } = wanted.deed
    const thing_id = given === null ? null : thingIdOf(db, given)

    return {
      deed: {
        ...wanted.deed,
        section_id: checked.orNone(section, section_id),
        thing_id: checked.orNone(thing, thing_id),
      },
    }
  }
  const { item_id, deed } = wanted
  if (deed.did !== 'details') return wanted

  return {
    item_id,
    deed: {
      ...deed,
      section_id: checked.orLeftOut(section, deed.section_id),
      add_labels: checked.withoutUnknown(label, deed.add_labels),
      remove_labels: checked.withoutUnknown(label, deed.remove_labels),
    },
  }
}

const thingDeedChecked = (deed: ThingDeed, checked: Checked): ThingDeed => {
  const { orNone, orRefused } = checked
  const whereItGoes = (wanted: string | null, spot: string | undefined) => {
    const place_id = orNone(place, wanted)

    return { place_id, spot: place_id === wanted ? spot : undefined }
  }
  switch (deed.did) {
    case 'added':
    case 'details':
      return { ...deed, details: withDetailsChecked(deed.details, checked) }
    case 'put_away':
      return { ...deed, ...whereItGoes(deed.place_id, deed.spot) }
    case 'moved': {
      const { place_id, spot } = whereItGoes(deed.to_place_id, deed.spot)

      return { ...deed, from_place_id: orRefused(place, deed.from_place_id), to_place_id: place_id, spot }
    }
    case 'counted':
    case 'spot':
    case 'used_up':
    case 'kept_there':
    case 'place_removed':
      orRefused(place, deed.place_id)

      return deed
    default:
      return deed
  }
}

export interface InList {
  id: string
  household_id: string | null
}

const asGone = (db: Database, items: Item[], deed: ItemWrite['deed'], joins_seen: number): Item[] =>
  deed.did === 'added' ? items.map((one) => itemGoneForAdded(db, one, deed, joins_seen)) : items

export const takeItem = (
  db: Database,
  call: SignedInCall,
  { id: list_id, household_id }: InList,
  written: ItemWrite,
  extras?: PartExtras,
): { change: Change; taken: Item | null } => {
  const wanted = itemWriteChecked(db, written, checkedIn(db, call, household_id))
  const { deed } = wanted
  if (deed.did === 'added') {
    checkItemId(db, list_id, deed.id)
    checkPartId(db, deed.part.id)
  }
  if (deed.did === 'amount') checkPartId(db, deed.part_id)
  if (deed.did === 'commented') checkCommentId(db, deed.comment_id)

  const wanted_id = deed.did === 'added' ? deed.id : (wanted.item_id ?? '')
  const ids = new Set([
    ...itemIdsNamed(db, list_id, wanted_id),
    ...(deed.did === 'added' ? itemIdsLike(db, list_id, deed) : []),
  ])
  if (deed.did !== 'added' && ids.size === 0) throw refused('not_found')
  if (deed.did === 'needs') checkNeedIds(db, [...ids][0] ?? '', deed.parts)

  const by = authorOf(db, call)
  const about: About = { kind: 'item', id: wanted_id, list_id, household_id }
  const joins_seen = joinsSeen(db, call)
  const made = startChange(db, call, by, about, whatWasDone(deed))
  const before = readItems(db, [...ids], call.viewer.account)
  const usual = mergeItem(asGone(db, before, deed, joins_seen), made, { ...wanted, list_id })
  if (usual === null) throw refused('not_found')

  const earlier = before.find((one) => one.id === usual.id)
  const { item: merged, taken } =
    earlier === undefined
      ? { item: usual, taken: null }
      : changeHalfOfItem(db, { now: earlier, usual, made, joins_seen }, wanted_id, deed)

  if (deed.did === 'comment_deleted') {
    forgetComment(
      db,
      before.flatMap(({ comments }) => comments),
      deed.comment_id,
    )
  }
  db.update(change).set({ object_id: merged.id }).where(eq(change.seq, made.seq)).run()
  saveItem(db, linkedByName(call, { before: earlier, after: merged, deed, made }), extras)
  tellAboutKept(db, { list_id, item_id: merged.id }, earlier, merged, {
    by: by.id,
    at: call.now.toISOString(),
  })

  const [saved = null] = readItems(db, [merged.id], call.viewer.account)

  return { change: { ...finishChange(call, made, { ...about, id: merged.id }), item: saved }, taken }
}

export const writeItem = (...which: Parameters<typeof takeItem>): Change => takeItem(...which).change

const linkedByName = (
  { deps: { db }, viewer }: SignedInCall,
  {
    before,
    after,
    deed,
    made,
  }: { before: Item | undefined; after: Item; deed: ItemWrite['deed']; made: Made },
): Item => {
  if (before === undefined || (isSameName(before.name, after.name) && !isNamedIn(deed, after))) return after
  const seen = listSeenOrDeleted(db, viewer, after.list_id)
  const { household_id } = seen.list
  const isNeeded = after.parts.some(({ kind }) => kind === 'need')
  if (isNeeded && isOutsider(seen)) return after
  const named = household_id === null ? null : thingNamed(db, household_id, after.name)
  const [known] = readThings(db, after.thing_id === null ? [] : [after.thing_id])

  return { ...after, thing_id: thingIdAfter({ before, after, deed, made }, { known, named }) }
}

const writeThing = (
  db: Database,
  call: SignedInCall,
  { id, household_id }: Pick<Thing, 'id' | 'household_id'>,
  logged: Logged,
  merge: (made: Made) => Thing,
): Change => {
  const by = authorOf(db, call)
  const about: About = { kind: 'thing', id, list_id: null, household_id }
  const made = startChange(db, call, by, about, logged)
  const merged = merge(made)
  const [earlier] = readThings(db, [merged.id])
  const doing = { at: call.now.toISOString(), by: by.id }
  db.update(change).set({ object_id: merged.id }).where(eq(change.seq, made.seq)).run()
  changingToBuy(db, doing, merged, () => saveThing(db, merged))
  tellAboutKept(db, { household_id, thing_id: merged.id }, earlier, merged, doing)
  const [saved = null] = readThings(db, [merged.id])

  return { ...finishChange(call, made, { ...about, id: merged.id }), thing: saved }
}

const checkThingId = (db: Database, household_id: string, id: string): void => {
  const [found] = readThings(db, [thingIdOf(db, id)])
  if (found !== undefined && found.household_id !== household_id) throw idIsTaken()
}

type NewNames = Parameters<typeof thingToAddTo>[2]

export const madeNext = (db: Database, call: SignedInCall): Made => {
  const by = authorOf(db, call)
  const seq = lastSeq(db) + 1
  const seen = call.made.seen === 'everything' ? seq : call.made.seen

  return { seq, seen, by: asAuthor(by), at: afterWhatWasSeen(db, call, by) }
}

export const findThing = (
  db: Database,
  call: SignedInCall,
  household_id: string,
  { id, name, details }: NewNames,
): Thing | undefined => {
  const ids = thingIdsLike(db, household_id, { id, name, other_names: namesBeside(details ?? {}) })
  const things = readThings(db, ids)
  const joins_seen = joinsSeen(db, call)
  const known = things.map((one) => thingGoneForAdded(db, one, { id, name }, joins_seen))
  const found = thingToAddTo(known, madeNext(db, call), { id, name, details })

  return things.find((one) => one.id === found?.id)
}

export const findThingFor = (
  db: Database,
  call: SignedInCall,
  household_id: string,
  { id, name, thing_id }: Pick<Item, 'id' | 'name' | 'thing_id'>,
): Thing | undefined => {
  const ids = thingIdsLike(db, household_id, { id: thing_id ?? id, name })
  const things = readThings(db, ids)
  const joins_seen = joinsSeen(db, call)
  const known = things.map((one) => thingGoneFor(db, one, { name, thing_id }, joins_seen))
  const found = thingToPutIn(known, madeNext(db, call), { id, name, thing_id })

  return things.find((one) => one.id === found?.id)
}

export const addThing = (
  db: Database,
  call: SignedInCall,
  household_id: string,
  { id, name, details = {} }: Pick<AddedThing, 'id' | 'name'> & Partial<Pick<AddedThing, 'details'>>,
  counts: readonly ThingDeed[] = [],
): Change => {
  checkThingId(db, household_id, id)
  const inHousehold = checkedIn(db, call, household_id)
  const checked = withDetailsChecked(details, inHousehold)
  const deed: AddedThing = { did: 'added', id, name, details: checked }
  const counted = counts.map((one) => thingDeedChecked(one, inHousehold))
  const known = findThing(db, call, household_id, deed)
  const joins_seen = joinsSeen(db, call)

  return writeThing(db, call, { id, household_id }, whatWasDone(deed), (made) =>
    known === undefined
      ? counted.reduce(
          (one, count) => mergeThing(one, made, count),
          newThing(household_id, made, { id, name, ...checked }),
        )
      : [deed, ...counted].reduce(
          (now, one) => changeHalfOfThing(db, { now, made, joins_seen }, id, one),
          known,
        ),
  )
}

export const changeThing = (db: Database, call: SignedInCall, id: string, deed: ThingDeed): Change => {
  if (deed.did === 'commented') checkCommentId(db, deed.comment_id)

  const [before] = readThings(db, [thingIdOf(db, id)])
  if (before === undefined) throw refused('not_found')

  const checked = thingDeedChecked(deed, checkedIn(db, call, before.household_id))
  if (deed.did === 'comment_deleted') forgetComment(db, before.comments, deed.comment_id)
  const joins_seen = joinsSeen(db, call)

  return writeThing(db, call, before, whatWasDone(checked), (made) =>
    checked.did === 'place_removed'
      ? mergeThing(before, made, checked)
      : changeHalfOfThing(db, { now: before, made, joins_seen }, id, checked),
  )
}

const doingBy = (call: SignedInCall, by: AuthorRow) => ({ by: by.id, at: call.now.toISOString() })

export const joinItems = (
  db: Database,
  call: SignedInCall,
  { id: list_id, household_id }: InList,
  [kept, other]: [Item, Item],
  thing_id: string | null,
): Change => {
  const by = authorOf(db, call)
  const { id } = kept
  const about: About = { kind: 'item', id, list_id, household_id }
  const doing = doingBy(call, by)
  const made = startChange(db, call, by, about, { did: 'details' })
  const joined = { ...joinedItem(kept, other, made), thing_id }
  noteJoinedItems(db, made, kept, other)
  dropNotices(db, { item_id: other.id }, doing)
  moveItemInto(db, other.id, id)
  saveItem(db, joined)
  tellAboutKept(db, { list_id, item_id: id }, kept, joined, doing)
  const [saved = null] = readItems(db, [id], call.viewer.account)

  return { ...finishChange(call, made, about), item: saved }
}

export const joinThings = (db: Database, call: SignedInCall, [kept, other]: [Thing, Thing]): Change => {
  const { id, household_id } = kept
  const by = authorOf(db, call)
  const about: About = { kind: 'thing', id, list_id: null, household_id }
  const doing = doingBy(call, by)
  const made = startChange(db, call, by, about, { did: 'details' })
  const joined = joinedThing(kept, other, made)
  const save = () => {
    noteJoinedThings(db, made, kept, other)
    dropNotices(db, { thing_id: other.id }, doing)
    moveThingInto(db, other.id, id)
    saveThing(db, joined)
  }
  changingToBuy(db, doing, joined, save, other.id)
  tellAboutKept(db, { household_id, thing_id: id }, kept, joined, doing)
  const [saved = null] = readThings(db, [id])

  return { ...finishChange(call, made, about), thing: saved }
}
