import type { Change, Deed, Item, ItemPart, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { nameKey } from '@grotti/shared'
import { and, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'
import type { NeedSet } from './feeders.ts'
import type { Group, Placed, Wanted } from './placing.ts'

import { itemPart, need, needBought, thing, thingAlias } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { isOutsider, listSeen } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { lastOfEach, NOTHING } from './changes.ts'
import { feedingApp, saveSet, setOf } from './feeding.ts'
import { readItems } from './items.ts'
import { knownFor } from './list-items.ts'
import { changingList } from './lists.ts'
import { forgetsUnknown, isChanged, isSameNeed, placed, placesOn } from './placing.ts'
import { thingsByName } from './things.ts'
import { madeNext, writeItem } from './writes.ts'

type List = SeenList['list']

type Sent = ReadInputOf<'replace_needs'>['needs'][number]

const mustDiffer = (needs: readonly Sent[]): void => {
  const keys = new Set<string>()
  for (const { key } of needs) {
    if (keys.has(key)) throw refused('bad_request', `The key ${key} is there twice`)
    keys.add(key)
  }
}

const readingThings = (db: Database, household_id: string | null): ((sent: Sent) => string | null) => {
  if (household_id === null) return () => null
  const byName = thingsByName(db, household_id)
  const things = db
    .select({ id: thing.id })
    .from(thing)
    .where(and(eq(thing.household_id, household_id), isNull(thing.removed_at)))
    .all()
  const aliases = db
    .select({ id: thingAlias.id, thing_id: thingAlias.thing_id })
    .from(thingAlias)
    .innerJoin(thing, eq(thing.id, thingAlias.thing_id))
    .where(and(eq(thing.household_id, household_id), isNull(thing.removed_at)))
    .all()
  const known = new Map([
    ...things.map(({ id }) => [id, id] as const),
    ...aliases.map(({ id, thing_id }) => [id, thing_id] as const),
  ])

  return ({ name, thing_id }) => known.get(thing_id ?? '') ?? byName.get(nameKey(name)) ?? null
}

const wantedOf =
  (thingFor: (sent: Sent) => string | null) =>
  (sent: Sent): Wanted => {
    const { key, name, thing_id = null, amount = null, unit = null, label = null } = sent

    return {
      key,
      name,
      name_key: nameKey(name),
      sent_thing_id: thing_id,
      thing_id: thingFor(sent),
      amount,
      unit: amount === null ? null : unit,
      label,
    }
  }

interface Writing {
  db: Database
  call: SignedInCall
  on: List
  set_id: string
}

const lasting: readonly Deed[] = ['commented', 'details', 'kept']

const firstToLast = ({ touches }: Item, joined: boolean): number | undefined =>
  touches
    .filter(({ did }) => lasting.includes(did) && !(joined && did === 'details'))
    .map(({ seq }) => seq)
    .toSorted((one, other) => one - other)
    .at(0)

const isEmpty = ({ removed, parts, ticks }: Item): boolean =>
  removed === null && parts.length === 0 && ticks.length === 0

const withoutEmpty = ({ db, call, on }: Writing, written: Change, joined: boolean): Change => {
  const { id, item: left } = written
  if (left === null || !isEmpty(left)) return written
  const first = firstToLast(left, joined)
  const made = first === undefined ? call.made : { ...call.made, seen: first - 1 }

  return writeItem(db, { ...call, made }, on, { item_id: id, deed: { did: 'not_needed' } })
}

const withoutLeftover = ({ db, call, on }: Writing, item_ids: readonly string[]): Change[] =>
  readItems(db, item_ids, null)
    .filter((one) => isEmpty(one) && one.kept === null && firstToLast(one, false) === undefined)
    .map(({ id }) => writeItem(db, call, on, { item_id: id, deed: { did: 'not_needed' } }))

const boughtWithIt = (db: Database, item_id: string): string[] =>
  db
    .select({ id: itemPart.id })
    .from(itemPart)
    .where(and(eq(itemPart.item_id, item_id), ne(itemPart.kind, 'need')))
    .all()
    .map(({ id }) => id)

const forgetBought = (db: Database, need_set_id: string, keys: readonly string[]): void => {
  db.delete(needBought)
    .where(and(eq(needBought.need_set_id, need_set_id), inArray(needBought.need_key, [...keys])))
    .run()
}

const letGoOfOldItems = (db: Database, need_set_id: string, groups: readonly Group[]): void => {
  const itemOf = new Map(groups.flatMap(({ place, needs }) => needs.map(({ want }) => [want.key, place.id])))
  const rows = db
    .select()
    .from(needBought)
    .where(and(eq(needBought.need_set_id, need_set_id), isNotNull(needBought.item_id)))
    .all()
  for (const { id, need_key, item_id } of rows) {
    const now = itemOf.get(need_key)
    if (now === undefined || now === item_id) continue
    db.update(needBought).set({ item_id: null }).where(eq(needBought.id, id)).run()
  }
}

const forgetUnknownAmounts = (db: Database, item_id: string, need_set_id: string, needs: Placed[]): void => {
  if (!forgetsUnknown(needs)) return
  const own = needs.map(({ want: { key: need_key } }) => ({ need_set_id, need_key }))
  const others = db
    .select({ need_set_id: itemPart.need_set_id, need_key: itemPart.need_key })
    .from(itemPart)
    .where(and(eq(itemPart.item_id, item_id), eq(itemPart.kind, 'need')))
    .all()
  for (const { need_set_id: set_id, need_key } of [...own, ...others]) {
    db.delete(needBought)
      .where(
        and(
          eq(needBought.need_set_id, set_id ?? ''),
          eq(needBought.need_key, need_key ?? ''),
          isNull(needBought.amount),
        ),
      )
      .run()
  }
}

const partsOf = ({ db, call, set_id: need_set_id }: Writing, needs: readonly Placed[]) => {
  const { by, seq, at } = madeNext(db, call)
  const made = needs.map(({ want: { key: need_key, amount, unit, label }, part }) => {
    const id = part?.id ?? newId()
    const its: ItemPart = { id, seq, kind: 'need', by, at: part?.at ?? at, amount, unit, label, url: null }

    return { its, extra: [id, { need_set_id, need_key }] as const }
  })

  return { parts: made.map(({ its }) => its), extras: new Map(made.map(({ extra }) => extra)) }
}

const changeNeeds = (
  writing: Writing,
  item_id: string,
  { needs, drops, needs_more }: { needs: readonly Placed[]; drops: string[]; needs_more: boolean },
): Change[] => {
  const { db, call, on } = writing
  const changed = needs.filter(isChanged)
  if (changed.length === 0 && drops.length === 0) return []
  const { parts, extras } = partsOf(writing, changed)

  return [writeItem(db, call, on, { item_id, deed: { did: 'needs', parts, drops, needs_more } }, extras)]
}

const addNeeds = (writing: Writing, id: string, [first, ...rest]: readonly Placed[]): Change[] => {
  if (first === undefined) return []
  const { db, call, on, set_id: need_set_id } = writing
  const { key: need_key, name, thing_id, amount, unit, label } = first.want
  const part = { id: newId(), kind: 'need' as const, amount, unit, label, url: null }
  const known = knownFor(db, on.household_id, { name, thing_id: thing_id ?? undefined })
  const added = writeItem(
    db,
    call,
    on,
    { deed: { did: 'added', id, name, ...known, part } },
    new Map([[part.id, { need_set_id, need_key }]]),
  )

  return [added, ...changeNeeds(writing, added.id, { needs: rest, drops: [], needs_more: true })]
}

const boughtIn = (db: Database, need_set_id: string): Set<string> =>
  new Set(
    db
      .selectDistinct({ key: needBought.need_key })
      .from(needBought)
      .where(eq(needBought.need_set_id, need_set_id))
      .all()
      .map(({ key }) => key),
  )

const saveNeeds = (
  db: Database,
  need_set_id: string,
  { wanted, at }: { wanted: readonly Wanted[]; at: string },
): void => {
  const keys = new Set(wanted.map(({ key }) => key))
  const bought = boughtIn(db, need_set_id)
  for (const { key, gone_at } of db.select().from(need).where(eq(need.need_set_id, need_set_id)).all()) {
    if (keys.has(key) || (bought.has(key) && gone_at !== null)) continue
    const which = and(eq(need.need_set_id, need_set_id), eq(need.key, key))
    if (bought.has(key)) db.update(need).set({ gone_at: at }).where(which).run()
    else db.delete(need).where(which).run()
  }
  for (const { key, name_key, sent_thing_id: thing_id } of wanted) {
    const set = { name_key, thing_id, gone_at: null }
    db.insert(need)
      .values({ need_set_id, key, ...set })
      .onConflictDoUpdate({ target: [need.need_set_id, need.key], set })
      .run()
  }
}

const alreadyLogged = (call: SignedInCall, on: List, item_ids: readonly string[]): Change[] => {
  const { deps, now, viewer } = call
  const by = asAuthor(authorOf(deps.db, call))
  const about = { kind: 'item' as const, list_id: on.id, household_id: on.household_id }

  return readItems(deps.db, item_ids, viewer.account).map((one) => ({
    seq: one.seq,
    at: now.toISOString(),
    by,
    ...about,
    ...NOTHING,
    id: one.id,
    item: one,
  }))
}

const isOutdated = ({ made }: SignedInCall, before: NeedSet | undefined): boolean =>
  before !== undefined && made.at < before.replaced_at

const replaceOn = (call: SignedInCall, on: List, needs: readonly Sent[]): Change[] => {
  const { db } = call.deps
  const app = feedingApp(db, call)
  mustDiffer(needs)
  const before = setOf(db, on.id, app)
  if (isOutdated(call, before)) return []
  const { id: set_id, item_ids: taken_over } = saveSet(db, on, app, before, {
    by: authorOf(db, call).id,
    at: call.made.at,
  })

  const wanted = needs.map(wantedOf(readingThings(db, on.household_id)))
  const rows = new Map(
    db
      .select()
      .from(need)
      .where(eq(need.need_set_id, set_id))
      .all()
      .map((row) => [row.key, row]),
  )
  const parts = db.select().from(itemPart).where(eq(itemPart.need_set_id, set_id)).all()
  const partOf = new Map(parts.map((part) => [part.need_key, part]))
  const places = placesOn(db, on.id, set_id)
  const byId = new Map(places.map((place) => [place.id, place]))

  const isOther = (want: Wanted): boolean => {
    const part = partOf.get(want.key)
    const row = rows.get(want.key)

    return (part !== undefined || row !== undefined) && !isSameNeed(want, row, byId.get(part?.item_id ?? ''))
  }
  const others = new Set(wanted.filter(isOther).map(({ key }) => key))
  forgetBought(db, set_id, [...others])

  const { groups, joined } = placed(
    { db, set_id, places, bought: boughtIn(db, set_id) },
    wanted.map((want) => ({ want, part: others.has(want.key) ? undefined : partOf.get(want.key) })),
  )
  letGoOfOldItems(db, set_id, groups)
  const stay = new Set(groups.flatMap(({ needs: all }) => all.map(({ part }) => part?.id)))
  const drops = Map.groupBy(
    parts.filter(({ id }) => !stay.has(id)),
    ({ item_id }) => item_id,
  )
  const dropsOn = (item_id: string) => (drops.get(item_id) ?? []).map(({ id }) => id)
  const used = new Set(groups.map(({ place }) => place.id))
  const left = [...drops.keys()].filter((item_id) => !used.has(item_id))
  const writing = { db, call, on, set_id }

  const changes = [
    ...withoutLeftover(
      writing,
      places.filter(({ id, is_empty }) => is_empty && !used.has(id)).map(({ id }) => id),
    ),
    ...left.flatMap((item_id) =>
      changeNeeds(writing, item_id, { needs: [], drops: dropsOn(item_id), needs_more: false }).map(
        (written) => withoutEmpty(writing, written, joined.has(item_id)),
      ),
    ),
    ...groups.flatMap(({ place: { id, is_new, is_there }, needs: all, needs_more }) => {
      if (is_there || needs_more) forgetUnknownAmounts(db, id, set_id, all)
      if (is_new) return addNeeds(writing, id, all)
      const gone = [...dropsOn(id), ...(!is_there && needs_more ? boughtWithIt(db, id) : [])]

      return changeNeeds(writing, id, { needs: all, drops: gone, needs_more })
    }),
  ]
  saveNeeds(db, set_id, { wanted, at: call.deps.now().toISOString() })

  return lastOfEach([...alreadyLogged(call, on, taken_over), ...changes])
}

const mustSeePantry = (seen: SeenList): void => {
  if (isOutsider(seen)) {
    throw refused('not_allowed', 'Only for an app that somebody in the household has connected')
  }
}

export const replaceNeeds = (
  call: SignedInCall,
  { list_id, needs }: ReadInputOf<'replace_needs'>,
): Written => {
  const seen = listSeen(call.deps.db, call.viewer, list_id)
  if (needs.length > 0) mustSeePantry(seen)

  return changingList(call, list_id, ({ list: on }) => replaceOn(call, on, needs))
}
