import type {
  Change,
  Item,
  ItemWrite,
  Made,
  Removal,
  Thing,
  ThingDeed,
  ThingDetails,
  Touch,
} from '@grotti/shared'

import { mergeItem, mergeThing, newThing } from '@grotti/shared'
import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { AuthorRow } from './authors.ts'
import type { PartExtras } from './items.ts'

import { change, comment, item, itemAlias, itemPart, thing } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { asAuthor, authorOf } from './authors.ts'
import { logChange } from './changes.ts'
import { itemIdsLike, itemIdsNamed, readItems, saveItem } from './items.ts'
import { readThings, saveThing } from './things.ts'

interface About {
  kind: 'item' | 'thing'
  id: string
  list_id: string | null
  household_id: string | null
}

const startChange = (db: Database, call: SignedInCall, by: AuthorRow, { id, ...about }: About): Made => {
  const { at, seen } = call.made
  const seq = logChange(db, {
    ...about,
    object_id: id,
    at: call.now.toISOString(),
    made_at: at,
    by: by.id,
  })

  return { seq, seen: seen === 'everything' ? seq : Math.min(seen, seq), by: asAuthor(by), at }
}

const whatWasDone = (
  { seq }: Made,
  { touches, removals }: { touches: Touch[]; removals: Removal[] },
): Partial<typeof change.$inferInsert> => {
  const touch = touches.find((one) => one.seq === seq)
  if (touch !== undefined) {
    const { did, amount, unit, text, place_id } = touch

    return { did, amount, unit, text, place_id }
  }
  const removal = removals.find((one) => one.seq === seq)

  return removal === undefined ? {} : { did: removal.did, place_id: removal.place_id }
}

const finishChange = (db: Database, call: SignedInCall, made: Made, about: About, held: Item | Thing) => {
  db.update(change)
    .set({ object_id: about.id, ...whatWasDone(made, held) })
    .where(eq(change.seq, made.seq))
    .run()

  return {
    seq: made.seq,
    at: call.now.toISOString(),
    by: made.by,
    ...about,
    item: null,
    thing: null,
    list: null,
    household: null,
    notice: null,
  }
}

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

export interface InList {
  id: string
  household_id: string | null
}

export const writeItem = (
  db: Database,
  call: SignedInCall,
  { id: list_id, household_id }: InList,
  wanted: ItemWrite,
  extras?: PartExtras,
): Change => {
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

  const by = authorOf(db, call)
  const about: About = { kind: 'item', id: wanted_id, list_id, household_id }
  const made = startChange(db, call, by, about)
  const merged = mergeItem(readItems(db, [...ids], call.viewer.account), made, { ...wanted, list_id })
  if (merged === null) throw refused('not_found')

  saveItem(db, merged, extras)

  const [saved = null] = readItems(db, [merged.id], call.viewer.account)

  return { ...finishChange(db, call, made, { ...about, id: merged.id }, merged), item: saved }
}

const writeThing = (
  db: Database,
  call: SignedInCall,
  { id, household_id }: Pick<Thing, 'id' | 'household_id'>,
  merge: (made: Made) => Thing,
): Change => {
  const about: About = { kind: 'thing', id, list_id: null, household_id }
  const made = startChange(db, call, authorOf(db, call), about)
  const merged = merge(made)
  saveThing(db, merged)

  return { ...finishChange(db, call, made, about, merged), thing: merged }
}

export const createThing = (
  db: Database,
  call: SignedInCall,
  household_id: string,
  wanted: { id: string; name: string } & ThingDetails,
): Change => {
  if (db.select().from(thing).where(eq(thing.id, wanted.id)).get() !== undefined) throw idIsTaken()

  return writeThing(db, call, { id: wanted.id, household_id }, (made) => newThing(household_id, made, wanted))
}

export const changeThing = (db: Database, call: SignedInCall, id: string, deed: ThingDeed): Change => {
  if (deed.did === 'commented') checkCommentId(db, deed.comment_id)

  const [before] = readThings(db, [id])
  if (before === undefined) throw refused('not_found')

  return writeThing(db, call, before, (made) => mergeThing(before, made, deed))
}
