import type { Household, HouseholdRole, HouseholdSummary } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'
import type { SQL } from 'drizzle-orm'

import { sayIn, sectionWith, usualEmojis, usualLabels, usualSections } from '@grotti/shared'
import { and, asc, count, eq, inArray, isNull, max } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenHousehold } from './access.ts'
import type { Doing } from './sight.ts'

import {
  account,
  connectionHousehold,
  household,
  invite,
  item,
  itemLabel,
  label,
  list,
  listGuest,
  member,
  place,
  section,
  thing,
} from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { householdRun, householdSeen, householdsSeen, mustRunHousehold } from './access.ts'
import { logChange } from './changes.ts'
import { langOf } from './languages.ts'
import { asPerson } from './people.ts'
import { changingSight, logHousehold, logPeopleIn, logThings, tellToReadAgain } from './sight.ts'

const membersOf = (db: Database, household_id: string) =>
  db
    .select({
      id: account.id,
      name: account.name,
      picture: account.picture,
      role: member.role,
      joined_at: member.joined_at,
      paused_at: account.paused_at,
    })
    .from(member)
    .innerJoin(account, eq(account.id, member.account_id))
    .where(eq(member.household_id, household_id))
    .orderBy(asc(member.joined_at), asc(account.name))
    .all()
    .toSorted((one, other) => Number(other.role === 'runs') - Number(one.role === 'runs'))

export const placesOf = (db: Database, household_id: string) =>
  db
    .select()
    .from(place)
    .where(eq(place.household_id, household_id))
    .orderBy(asc(place.position), asc(place.name))
    .all()

export const sectionsOf = (db: Database, household_id: string) =>
  db
    .select({ id: section.id, name: section.name })
    .from(section)
    .where(eq(section.household_id, household_id))
    .orderBy(asc(section.position), asc(section.name))
    .all()

export const labelsIn = (db: Database, household_id: string) =>
  db
    .select({ id: label.id, name: label.name, emoji: label.emoji })
    .from(label)
    .where(eq(label.household_id, household_id))
    .orderBy(asc(label.position), asc(label.name))
    .all()

const described = (db: Database, { household: { id, name, measures }, role }: SeenHousehold): Household => ({
  id,
  name,
  role,
  measures,
  members: membersOf(db, id).map((one) => ({
    person: asPerson(one),
    role: one.role,
    joined_at: one.joined_at,
  })),
  places: placesOf(db, id),
  sections: sectionsOf(db, id),
  labels: labelsIn(db, id),
})

export const getHousehold = (db: Database, viewer: Viewer, household_id: string): Household =>
  described(db, householdSeen(db, viewer, household_id))

export const listHouseholds = (db: Database, viewer: Viewer): HouseholdSummary[] =>
  householdsSeen(db, viewer)
    .map(({ household: { id, name }, role }) => ({
      id,
      name,
      role,
      people: membersOf(db, id).map(asPerson),
      list_count:
        db
          .select({ lists: count() })
          .from(list)
          .where(and(eq(list.household_id, id), isNull(list.deleted_at)))
          .get()?.lists ?? 0,
    }))
    .toSorted((one, other) => one.name.localeCompare(other.name, 'sv'))

export const createHousehold = (db: Database, viewer: Viewer, name: string, doing: Doing): Household => {
  const id = newId()
  const account_id = viewer.account.id
  const say = sayIn(langOf(db, viewer.account))
  changingSight(db, [account_id], doing, () => {
    db.insert(household).values({ id, name, created_at: doing.at }).run()
    db.insert(member).values({ household_id: id, account_id, role: 'runs', joined_at: doing.at }).run()
    for (const [position, key] of usualSections.entries()) {
      db.insert(section)
        .values({ id: newId(), household_id: id, name: say(key), position })
        .run()
    }
    for (const [position, key] of usualLabels.entries()) {
      db.insert(label)
        .values({ id: newId(), household_id: id, name: say(key), emoji: usualEmojis[key], position })
        .run()
    }
    if (viewer.connection !== null && !viewer.connection.every_household) {
      db.insert(connectionHousehold)
        .values({ connection_id: viewer.connection.id, household_id: id, account_id })
        .run()
    }
  })

  return described(db, { household: { id, name, measures: 'kitchen', created_at: doing.at }, role: 'runs' })
}

export const updateHousehold = (
  db: Database,
  viewer: Viewer,
  { household_id, name, measures }: ReadInputOf<'update_household'>,
  doing: Doing,
): Household => {
  householdRun(db, viewer, household_id)
  if (name !== undefined || measures !== undefined) {
    db.update(household).set({ name, measures }).where(eq(household.id, household_id)).run()
    logHousehold(db, household_id, doing)
  }

  return getHousehold(db, viewer, household_id)
}

const memberOf = (db: Database, household_id: string, account_id: string) => {
  const found = membersOf(db, household_id).find(({ id }) => id === account_id)
  if (found === undefined) throw refused('not_found')

  return found
}

const isOnlyRunner = (db: Database, household_id: string, account_id: string): boolean => {
  const running = membersOf(db, household_id).filter(({ role }) => role === 'runs')

  return (
    running.some(({ id }) => id === account_id) &&
    running.every(({ id, paused_at }) => paused_at !== null || id === account_id)
  )
}

const someoneHasToRun = () =>
  refused('conflict', 'Someone has to run the household. Choose someone else for that first')

const whereMember = (household_id: string, account_id: string) =>
  and(eq(member.household_id, household_id), eq(member.account_id, account_id))

export const setMemberRole = (
  db: Database,
  viewer: Viewer,
  { household_id, account_id, role }: { household_id: string; account_id: string; role: HouseholdRole },
  doing: Doing,
): Household => {
  householdRun(db, viewer, household_id)
  const found = memberOf(db, household_id, account_id)
  if (found.role !== role) {
    if (role === 'member' && isOnlyRunner(db, household_id, account_id)) throw someoneHasToRun()
    db.update(member).set({ role }).where(whereMember(household_id, account_id)).run()
    logPeopleIn(db, household_id, doing)
  }

  return getHousehold(db, viewer, household_id)
}

export const stopLinksForMany = (db: Database, household_id: string): void => {
  db.delete(invite)
    .where(and(eq(invite.household_id, household_id), eq(invite.for_many, true)))
    .run()
}

export const stopLinksForManyTo = (db: Database, account_id: string): void => {
  const member_of = db
    .select({ id: member.household_id })
    .from(member)
    .where(eq(member.account_id, account_id))
    .all()
  const guest_of = db
    .select({ id: list.household_id })
    .from(listGuest)
    .innerJoin(list, eq(list.id, listGuest.list_id))
    .where(eq(listGuest.account_id, account_id))
    .all()
  for (const { id } of [...member_of, ...guest_of]) {
    if (id !== null) stopLinksForMany(db, id)
  }
}

const takeOut = (db: Database, household_id: string, account_id: string, doing: Doing): void => {
  const its_lists = db.select({ id: list.id }).from(list).where(eq(list.household_id, household_id))
  changingSight(db, [account_id], doing, () => {
    db.delete(member).where(whereMember(household_id, account_id)).run()
    db.delete(listGuest)
      .where(and(eq(listGuest.account_id, account_id), inArray(listGuest.list_id, its_lists)))
      .run()
  })
  stopLinksForMany(db, household_id)
  logPeopleIn(db, household_id, doing)
}

export const removeMember = (
  db: Database,
  viewer: Viewer,
  { household_id, account_id }: { household_id: string; account_id: string },
  doing: Doing,
): Household => {
  householdRun(db, viewer, household_id)
  memberOf(db, household_id, account_id)
  if (account_id === viewer.account.id) {
    throw refused('conflict', 'To take yourself out of the household, use leave_household')
  }
  takeOut(db, household_id, account_id, doing)

  return getHousehold(db, viewer, household_id)
}

const guestsIn = (db: Database, household_id: string): string[] =>
  db
    .select({ id: listGuest.account_id })
    .from(listGuest)
    .innerJoin(list, eq(list.id, listGuest.list_id))
    .where(eq(list.household_id, household_id))
    .all()
    .map(({ id }) => id)

export const closeHousehold = (db: Database, household_id: string, doing: Doing): void => {
  const losing = new Set([...membersOf(db, household_id).map(({ id }) => id), ...guestsIn(db, household_id)])
  changingSight(db, [...losing], doing, () =>
    db.delete(household).where(eq(household.id, household_id)).run(),
  )
}

export const leaveHousehold = (
  db: Database,
  viewer: Viewer,
  { household_id, and_delete = false }: ReadInputOf<'leave_household'>,
  doing: Doing,
): { done: true } => {
  householdSeen(db, viewer, household_id)
  const { id } = viewer.account
  if (membersOf(db, household_id).length === 1) {
    if (!and_delete) {
      throw refused('conflict', 'Nobody else is in the household, so it is deleted. Say so with and_delete')
    }
    closeHousehold(db, household_id, doing)
  } else {
    if (isOnlyRunner(db, household_id, id)) throw someoneHasToRun()
    takeOut(db, household_id, id, doing)
  }

  return { done: true }
}

export const passOnHouseholds = (db: Database, account_id: string, doing: Doing): void => {
  const theirs = db.select().from(member).where(eq(member.account_id, account_id)).all()
  for (const { household_id } of theirs) {
    const others = membersOf(db, household_id).filter(({ id }) => id !== account_id)
    const next = others.find(({ paused_at }) => paused_at === null) ?? others[0]
    if (next === undefined) {
      closeHousehold(db, household_id, doing)
    } else {
      if (isOnlyRunner(db, household_id, account_id)) {
        db.update(member).set({ role: 'runs' }).where(whereMember(household_id, next.id)).run()
      }
      takeOut(db, household_id, account_id, doing)
    }
  }
}

export const joinHousehold = (
  db: Database,
  { household_id, account_id }: { household_id: string; account_id: string },
  doing: Doing,
): void => {
  changingSight(db, [account_id], doing, () =>
    db.insert(member).values({ household_id, account_id, role: 'member', joined_at: doing.at }).run(),
  )
  logPeopleIn(db, household_id, doing)
}

const logItems = (db: Database, which: SQL | undefined, { by, at }: Doing): void => {
  const theirs = db
    .select({ id: item.id, list_id: item.list_id, household_id: list.household_id })
    .from(item)
    .innerJoin(list, eq(list.id, item.list_id))
    .where(which)
    .all()
  for (const { id, ...where } of theirs) {
    const seq = logChange(db, { at, made_at: at, by, kind: 'item', object_id: id, did: 'details', ...where })
    db.update(item).set({ seq }).where(eq(item.id, id)).run()
  }
}

const MOST_SECTIONS = 100

export const sectionNamed = (
  db: Database,
  viewer: Viewer,
  household_id: string,
  name: string,
  doing: Doing,
): { id: string; made: { seq: number; household: Household } | null } => {
  const sections = sectionsOf(db, household_id)
  const known = sectionWith(sections, name)
  if (known !== undefined) return { id: known.id, made: null }
  mustRunHousehold(db, viewer, household_id)
  if (sections.length >= MOST_SECTIONS) throw refused('bad_request', 'The household has too many sections')
  const id = newId()
  const last = db
    .select({ position: max(section.position) })
    .from(section)
    .where(eq(section.household_id, household_id))
    .get()
  db.insert(section)
    .values({ id, household_id, name, position: (last?.position ?? -1) + 1 })
    .run()
  const seq = logHousehold(db, household_id, doing)
  tellToReadAgain(db, household_id, doing)

  return { id, made: { seq, household: getHousehold(db, viewer, household_id) } }
}

interface InOrder {
  id?: string | undefined
  name: string
  emoji?: string | null
}

const isSameOrder = (one: readonly InOrder[], other: readonly InOrder[]): boolean =>
  one.length === other.length &&
  one.every(
    ({ id, name, emoji }, at) =>
      id === other[at]?.id && name === other[at]?.name && emoji === other[at]?.emoji,
  )

const goneFrom = (
  now: readonly (InOrder & { id: string })[],
  {
    wanted,
    before,
    what,
  }: { wanted: readonly InOrder[]; before: readonly InOrder[] | undefined; what: string },
): string[] => {
  if (before !== undefined && !isSameOrder(now, before)) {
    throw refused('conflict', `Someone has changed the ${what}s since you read them`)
  }
  const known = now.map(({ id }) => id)
  const kept = wanted.flatMap(({ id }) => (id === undefined ? [] : [id]))
  if (kept.some((id) => !known.includes(id))) throw refused('bad_request', `There is no ${what} with that id`)
  if (new Set(kept).size < kept.length) throw refused('bad_request', `A ${what} can only be there once`)

  return known.filter((id) => !kept.includes(id))
}

export const setStoreOrder = (
  db: Database,
  viewer: Viewer,
  { household_id, sections, before }: ReadInputOf<'set_store_order'>,
  doing: Doing,
): Household => {
  householdRun(db, viewer, household_id)
  const gone = goneFrom(sectionsOf(db, household_id), { wanted: sections, before, what: 'section' })
  for (const id of gone) {
    logThings(db, eq(thing.section_id, id), 'details', doing)
    logItems(db, eq(item.section_id, id), doing)
    db.delete(section).where(eq(section.id, id)).run()
  }
  for (const [position, { id = newId(), name }] of sections.entries()) {
    db.insert(section)
      .values({ id, household_id, name, position })
      .onConflictDoUpdate({ target: section.id, set: { name, position } })
      .run()
  }
  logHousehold(db, household_id, doing)
  tellToReadAgain(db, household_id, doing)

  return getHousehold(db, viewer, household_id)
}

export const setLabels = (
  db: Database,
  viewer: Viewer,
  { household_id, labels, before }: ReadInputOf<'set_labels'>,
  doing: Doing,
): Household => {
  householdRun(db, viewer, household_id)
  const gone = goneFrom(labelsIn(db, household_id), { wanted: labels, before, what: 'label' })
  for (const id of gone) {
    const marked = db.select({ id: itemLabel.item_id }).from(itemLabel).where(eq(itemLabel.label_id, id))
    logItems(db, inArray(item.id, marked), doing)
    db.delete(label).where(eq(label.id, id)).run()
  }
  for (const [position, { id = newId(), name, emoji }] of labels.entries()) {
    db.insert(label)
      .values({ id, household_id, name, emoji, position })
      .onConflictDoUpdate({ target: label.id, set: { name, emoji, position } })
      .run()
  }
  logHousehold(db, household_id, doing)
  tellToReadAgain(db, household_id, doing)

  return getHousehold(db, viewer, household_id)
}
