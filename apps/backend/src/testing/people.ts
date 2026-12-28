import type { Right } from '@grotti/shared'

import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'

import {
  account,
  connection,
  connectionHousehold,
  connectionList,
  household,
  list,
  listGuest,
  member,
} from '../db/schema.ts'
import { viewerByAccessToken, viewerBySession } from '../gateway/viewer.ts'
import { startSession } from '../services/sessions.ts'
import { mintToken, newId } from '../tokens.ts'

export interface Someone {
  id: string
  token: string
  viewer: () => Viewer
}

const present = (viewer: Viewer | null): Viewer => {
  if (viewer === null) throw new Error('Nobody is signed in with this token')

  return viewer
}

export const makePerson = (
  { db, now }: Pick<Deps, 'db' | 'now'>,
  name: string,
  role: 'user' | 'admin' | 'superadmin' = 'user',
): Someone => {
  const id = newId()
  db.insert(account).values({ id, name, role, lang: 'sv', created_at: now().toISOString() }).run()
  const token = startSession(db, id, now())

  return { id, token, viewer: () => present(viewerBySession(db, token, now())) }
}

export const makeApp = (
  { db, now }: Pick<Deps, 'db' | 'now'>,
  { id: account_id }: Someone,
  given: {
    rights: Right[]
    lists?: string[] | 'every'
    households?: string[] | 'every'
    kind?: 'app' | 'assistant' | 'phone' | 'key'
    name?: string
    access_expires_at?: string
  },
): Someone => {
  const id = newId()
  const { token, token_hash } = mintToken()
  const { lists = [], households = [], kind = 'app', name = 'Byggvir', rights, access_expires_at } = given
  db.insert(connection)
    .values({
      id,
      account_id,
      kind,
      name,
      rights,
      every_list: lists === 'every',
      every_household: households === 'every',
      access_hash: token_hash,
      access_expires_at,
      created_at: now().toISOString(),
    })
    .run()
  for (const list_id of lists === 'every' ? [] : lists) {
    db.insert(connectionList).values({ connection_id: id, list_id }).run()
  }
  for (const household_id of households === 'every' ? [] : households) {
    db.insert(connectionHousehold).values({ connection_id: id, household_id, account_id }).run()
  }

  return { id, token, viewer: () => present(viewerByAccessToken(db, token, now())) }
}

export const makeHousehold = (
  { db, now }: Pick<Deps, 'db' | 'now'>,
  { name = 'Ekbacken', runs, members = [] }: { name?: string; runs: Someone[]; members?: Someone[] },
): string => {
  const id = newId()
  const joined_at = now().toISOString()
  db.insert(household).values({ id, name, created_at: joined_at }).run()
  for (const { role, people } of [
    { role: 'runs' as const, people: runs },
    { role: 'member' as const, people: members },
  ]) {
    for (const { id: account_id } of people) {
      db.insert(member).values({ household_id: id, account_id, role, joined_at }).run()
    }
  }

  return id
}

export const makeList = (
  { db, now }: Pick<Deps, 'db' | 'now'>,
  given: { name?: string; maker: Someone; household_id?: string; guests?: Someone[] },
): string => {
  const { name = 'Veckohandling', maker, household_id = null, guests = [] } = given
  const id = newId()
  const created_at = now().toISOString()
  db.insert(list).values({ id, seq: 0, name, household_id, made_by: maker.id, created_at }).run()
  for (const { id: account_id } of guests) {
    db.insert(listGuest).values({ list_id: id, account_id, joined_at: created_at }).run()
  }

  return id
}
