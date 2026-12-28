import type { ListSummary, Person } from '@grotti/shared'

import { and, asc, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SeenList } from './access.ts'

import { account, listGuest, member } from '../db/schema.ts'

type ListRow = SeenList['list']

const person = { id: account.id, name: account.name, picture: account.picture }

type PersonRow = Pick<typeof account.$inferSelect, 'id' | 'name' | 'picture'>

export const asPerson = ({ id, name, picture }: PersonRow): Person => ({
  id,
  name,
  picture: picture ?? undefined,
})

export const guestsOn = (db: Database, list_id: string): ListSummary['guests'] =>
  db
    .select({ person, joined_at: listGuest.joined_at })
    .from(listGuest)
    .innerJoin(account, eq(account.id, listGuest.account_id))
    .where(eq(listGuest.list_id, list_id))
    .orderBy(asc(listGuest.joined_at), asc(account.name))
    .all()
    .map((guest) => ({ ...guest, person: asPerson(guest.person) }))

export const personById = (db: Database, id: string | null): Person | null => {
  const row = id === null ? undefined : db.select(person).from(account).where(eq(account.id, id)).get()

  return row === undefined ? null : asPerson(row)
}

const membersFor = (db: Database, { household_id, made_by }: ListRow): Person[] => {
  if (household_id === null) return [personById(db, made_by) ?? []].flat()

  return db
    .select(person)
    .from(member)
    .innerJoin(account, eq(account.id, member.account_id))
    .where(eq(member.household_id, household_id))
    .orderBy(asc(member.joined_at), asc(account.name))
    .all()
    .map(asPerson)
}

export const peopleOn = (db: Database, list: ListRow): Person[] => {
  const all = [...membersFor(db, list), ...guestsOn(db, list.id).map((guest) => guest.person)]

  return [...new Map(all.map((one) => [one.id, one])).values()]
}

export const isMember = (db: Database, household_id: string, account_id: string): boolean =>
  db
    .select()
    .from(member)
    .where(and(eq(member.household_id, household_id), eq(member.account_id, account_id)))
    .get() !== undefined
