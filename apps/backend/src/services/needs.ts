import type { Change, Item, ItemPart, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { nameKey } from '@grotti/shared'
import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'
import type { NeedSet } from './feeding.ts'

import { author, item, itemPart, need, needBought, thing, thingAlias } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { authorOf } from './authors.ts'
import { lastOfEach } from './changes.ts'
import { feedingApp, saveSet, setOf } from './feeding.ts'
import { knownFor } from './list-items.ts'
import { changingList } from './lists.ts'
import { thingsByName } from './things.ts'
import { madeNext, writeItem } from './writes.ts'

type List = SeenList['list']

type PartRow = typeof itemPart.$inferSelect

interface Wanted {
  key: string
  name: string
  name_key: string
  sent_thing_id: string | null
  thing_id: string | null
  amount: number | null
  unit: string | null
  label: string | null
}

interface Place {
  id: string
  name_key: string
  thing_id: string | null
  is_there: boolean
  is_new: boolean
}

interface Placed {
  want: Wanted
  part: PartRow | undefined
}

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

const placesOn = (db: Database, list_id: string): Place[] =>
  db
    .select({
      id: item.id,
      name_key: item.name_key,
      thing_id: item.thing_id,
      is_there: sql`${item.removed_at} is null`.mapWith(Boolean),
    })
    .from(item)
    .where(eq(item.list_id, list_id))
    .orderBy(item.added_at, item.id)
    .all()
    .map((one) => ({ ...one, is_new: false }))

type Like = Pick<Place, 'name_key' | 'thing_id'>

const isSameThing = (one: Like, other: Like): boolean =>
  one.thing_id === null || other.thing_id === null
    ? one.name_key === other.name_key
    : one.thing_id === other.thing_id

const lookingUp = (places: readonly Place[]) => {
  const byThing = new Map<string, Place[]>()
  const byName = new Map<string, Place[]>()
  const push = (all: Map<string, Place[]>, key: string, place: Place) => {
    const found = all.get(key)
    if (found === undefined) all.set(key, [place])
    else found.push(place)
  }
  const add = (place: Place) => {
    if (place.thing_id !== null) push(byThing, place.thing_id, place)
    push(byName, place.name_key, place)
  }
  places.forEach(add)

  return {
    add,
    alike: (like: Like): Place[] =>
      [
        ...(like.thing_id === null ? [] : (byThing.get(like.thing_id) ?? [])),
        ...(byName.get(like.name_key) ?? []),
      ].filter((one) => isSameThing(one, like)),
  }
}

type NeedRow = typeof need.$inferSelect

const isSameNeed = (want: Wanted, sent: NeedRow | undefined, place: Place | undefined): boolean => {
  const has_same_name = sent?.name_key === want.name_key
  if (sent !== undefined && has_same_name && sent.thing_id === want.sent_thing_id) return true
  if (want.sent_thing_id !== null && want.sent_thing_id === sent?.thing_id) return true

  return place === undefined
    ? sent !== undefined && isSameThing(want, sent)
    : isSameThing(want, place) || (has_same_name && place.thing_id === null)
}

const isMore = ({ want, part }: Placed): boolean =>
  part === undefined || part.unit !== want.unit || (want.amount ?? 0) > (part.amount ?? 0)

const isChanged = ({ want, part }: Placed): boolean =>
  part === undefined || part.amount !== want.amount || part.unit !== want.unit || part.label !== want.label

const placed = (
  all: readonly Placed[],
  byId: ReadonlyMap<string, Place>,
  places: readonly Place[],
): Map<string, { place: Place; needs: Placed[] }> => {
  const { add, alike } = lookingUp(places)
  const groups = new Map<string, { place: Place; needs: Placed[] }>()
  const put = (place: Place, needs: readonly Placed[]) => {
    const group = groups.get(place.id) ?? { place, needs: [] }
    groups.set(place.id, { place, needs: [...group.needs, ...needs] })
  }
  const stays = Map.groupBy(all, ({ part }) => part?.item_id)
  for (const [item_id, needs] of stays) {
    const place = byId.get(item_id ?? '')
    if (place !== undefined) put(place, needs)
  }

  const arriving = Map.groupBy(stays.get(undefined) ?? [], ({ want }) => {
    const found = alike(want)
    const place = found.find(({ is_there }) => is_there) ?? found.findLast(({ id }) => groups.has(id))
    if (place !== undefined) return place
    const { name_key, thing_id } = want
    const made = { id: newId(), name_key, thing_id, is_there: true, is_new: true }
    add(made)

    return made
  })
  for (const [place, needs] of arriving) put(place, needs)

  for (const { place, needs } of groups.values()) {
    if (place.is_there) continue
    const instead = alike(place).find(({ is_there }) => is_there)
    if (instead === undefined) continue
    if (!needs.some(isMore) && !groups.get(instead.id)?.needs.some(isMore)) continue
    groups.delete(place.id)
    put(
      instead,
      needs.map(({ want }) => ({ want, part: undefined })),
    )
  }

  return groups
}

interface Writing {
  db: Database
  call: SignedInCall
  on: List
  set_id: string
  app_key: string
}

const firstDoneByPeople = ({ touches }: Item): number | undefined =>
  touches
    .filter(({ did }) => did !== 'needs' && did !== 'added')
    .map(({ seq }) => seq)
    .toSorted((one, other) => one - other)
    .at(0)

const withoutEmpty = ({ db, call, on }: Writing, written: Change): Change => {
  const { id, item: left } = written
  if (left === null || left.removed !== null || left.parts.length > 0 || left.ticks.length > 0) return written
  const first = firstDoneByPeople(left)
  const made = first === undefined ? call.made : { ...call.made, seen: first - 1 }

  return writeItem(db, { ...call, made }, on, { item_id: id, deed: { did: 'removed' } })
}

const boughtWithIt = (db: Database, item_id: string): string[] =>
  db
    .select({ id: itemPart.id })
    .from(itemPart)
    .where(and(eq(itemPart.item_id, item_id), ne(itemPart.kind, 'need')))
    .all()
    .map(({ id }) => id)

const withoutOwnMark = ({ db, call, on, app_key }: Writing, written: Change): Change => {
  const removal = written.item?.kept?.removal
  if (removal === undefined) return written
  const by = db.select().from(author).where(eq(author.id, removal.by.id)).get()

  return by?.app_key === app_key
    ? writeItem(db, call, on, { item_id: written.id, deed: { did: 'kept' } })
    : written
}

const forgetBought = (db: Database, need_set_id: string, keys: readonly string[]): void => {
  db.delete(needBought)
    .where(and(eq(needBought.need_set_id, need_set_id), inArray(needBought.need_key, [...keys])))
    .run()
}

const forgetUnknownAmounts = (db: Database, need_set_id: string, needs: readonly Placed[]): void => {
  if (!needs.some((one) => one.want.amount !== null && isMore(one))) return
  const keys = needs.map(({ want }) => want.key)
  db.delete(needBought)
    .where(
      and(
        eq(needBought.need_set_id, need_set_id),
        inArray(needBought.need_key, keys),
        isNull(needBought.amount),
      ),
    )
    .run()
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
  { needs, drops }: { needs: readonly Placed[]; drops: string[] },
): Change[] => {
  const { db, call, on } = writing
  const changed = needs.filter(isChanged)
  if (changed.length === 0 && drops.length === 0) return []
  const { parts, extras } = partsOf(writing, changed)
  const written = writeItem(db, call, on, { item_id, deed: { did: 'needs', parts, drops } }, extras)

  return [parts.length === 0 ? withoutEmpty(writing, written) : withoutOwnMark(writing, written)]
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

  return [added, ...changeNeeds(writing, added.id, { needs: rest, drops: [] })]
}

const saveNeeds = (db: Database, need_set_id: string, wanted: readonly Wanted[]): void => {
  const keys = new Set(wanted.map(({ key }) => key))
  const bought = new Set(
    db
      .selectDistinct({ key: needBought.need_key })
      .from(needBought)
      .where(eq(needBought.need_set_id, need_set_id))
      .all()
      .map(({ key }) => key),
  )
  for (const { key } of db.select().from(need).where(eq(need.need_set_id, need_set_id)).all()) {
    if (keys.has(key) || bought.has(key)) continue
    db.delete(need)
      .where(and(eq(need.need_set_id, need_set_id), eq(need.key, key)))
      .run()
  }
  for (const { key, name_key, sent_thing_id: thing_id } of wanted) {
    db.insert(need)
      .values({ need_set_id, key, name_key, thing_id })
      .onConflictDoUpdate({ target: [need.need_set_id, need.key], set: { name_key, thing_id } })
      .run()
  }
}

const isOutdated = ({ made }: SignedInCall, before: NeedSet | undefined): boolean =>
  before !== undefined && made.at < before.replaced_at

const replaceOn = (call: SignedInCall, on: List, needs: readonly Sent[]): Change[] => {
  const { db } = call.deps
  const app = feedingApp(db, call)
  mustDiffer(needs)
  const before = setOf(db, on.id, app)
  if (isOutdated(call, before)) return []
  const set_id = saveSet(db, on, app, before, { by: authorOf(db, call).id, at: call.made.at })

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
  const places = placesOn(db, on.id)
  const byId = new Map(places.map((place) => [place.id, place]))

  const isOther = (want: Wanted): boolean => {
    const part = partOf.get(want.key)
    const row = rows.get(want.key)

    return (part !== undefined || row !== undefined) && !isSameNeed(want, row, byId.get(part?.item_id ?? ''))
  }
  const others = new Set(wanted.filter(isOther).map(({ key }) => key))
  forgetBought(db, set_id, [...others])

  const groups = placed(
    wanted.map((want) => ({ want, part: others.has(want.key) ? undefined : partOf.get(want.key) })),
    byId,
    places,
  )
  const stay = new Set([...groups.values()].flatMap(({ needs: all }) => all.map(({ part }) => part?.id)))
  const drops = Map.groupBy(
    parts.filter(({ id }) => !stay.has(id)),
    ({ item_id }) => item_id,
  )
  const dropsOn = (item_id: string) => (drops.get(item_id) ?? []).map(({ id }) => id)
  const left = [...drops.keys()].filter((item_id) => !groups.has(item_id))
  const writing = { db, call, on, set_id, app_key: app.app_key }

  const changes = [
    ...left.flatMap((item_id) => changeNeeds(writing, item_id, { needs: [], drops: dropsOn(item_id) })),
    ...[...groups.values()].flatMap(({ place: { id, is_new, is_there }, needs: all }) => {
      forgetUnknownAmounts(db, set_id, all)
      const comes_back = !is_there && all.some(isMore)
      const gone = [...dropsOn(id), ...(comes_back ? boughtWithIt(db, id) : [])]

      return is_new ? addNeeds(writing, id, all) : changeNeeds(writing, id, { needs: all, drops: gone })
    }),
  ]
  saveNeeds(db, set_id, wanted)

  return lastOfEach(changes)
}

export const replaceNeeds = (call: SignedInCall, { list_id, needs }: ReadInputOf<'replace_needs'>): Written =>
  changingList(call, list_id, ({ list: on }) => replaceOn(call, on, needs))
