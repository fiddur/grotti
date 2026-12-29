import type { ServerRole, User } from '@grotti/shared'

import { and, asc, eq, isNull, ne } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { AccountRow } from './accounts.ts'
import type { Settings } from './settings.ts'
import type { Doing } from './sight.ts'

import { account, connection, deviceLink, household, invite, list, listGuest, member } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { listsSeenBy } from './access.ts'
import { accountById } from './accounts.ts'
import { passOnHouseholds, stopLinksForManyTo } from './households.ts'
import { markLinks } from './ica-links.ts'
import { forgetLinksBy, makeLockedOutLink } from './links.ts'
import { giveNotice } from './notices.ts'
import { endOtherSessions } from './sessions.ts'
import { settingsOf } from './settings.ts'
import { logList } from './sight.ts'
import { waysOf } from './ways.ts'

export const mustBeSuperadmin = ({ account: { role } }: Viewer): void => {
  if (role !== 'superadmin') throw refused('not_allowed', 'Only for superadmins')
}

const describing =
  (db: Database, settings: Settings) =>
  ({ id, name, email, role, paused_at, created_at, last_here_at, picture }: AccountRow): User => ({
    id,
    name,
    email,
    role,
    paused: paused_at !== null,
    signs_in_with: [
      ...new Set(
        waysOf(db, settings, id)
          .filter(({ works }) => works)
          .map(({ kind }) => (kind === 'oidc' ? (settings.oidc_name ?? kind) : kind)),
      ),
    ],
    households: db
      .select({ name: household.name })
      .from(member)
      .innerJoin(household, eq(household.id, member.household_id))
      .where(eq(member.account_id, id))
      .orderBy(asc(household.name))
      .all()
      .map((one) => one.name),
    joined_at: created_at,
    last_here_at,
    picture: picture ?? undefined,
  })

const mustBeAdmin = ({ account: { role } }: Viewer): void => {
  if (role === 'user') throw refused('not_allowed', 'Only for admins')
}

export const listUsers = (db: Database, viewer: Viewer) => {
  mustBeAdmin(viewer)

  return {
    users: db
      .select()
      .from(account)
      .all()
      .map(describing(db, settingsOf(db)))
      .toSorted((one, other) => one.name.localeCompare(other.name, 'sv')),
  }
}

const found = (db: Database, account_id: string): AccountRow => {
  const row = accountById(db, account_id)
  if (row === undefined) throw refused('not_found')

  return row
}

const userNow = (db: Database, account_id: string): User =>
  describing(db, settingsOf(db))(found(db, account_id))

const keepOneSuperadmin = (db: Database, losing: AccountRow): void => {
  const others = db
    .select()
    .from(account)
    .where(and(eq(account.role, 'superadmin'), isNull(account.paused_at)))
    .all()
    .filter(({ id }) => id !== losing.id)
  if (losing.role === 'superadmin' && losing.paused_at === null && others.length === 0) {
    throw refused('conflict', 'Someone has to be superadmin. Choose someone else for that first')
  }
}

const inCareOf = (db: Database, viewer: Viewer, account_id: string): AccountRow => {
  mustBeAdmin(viewer)
  const row = found(db, account_id)
  if (row.id === viewer.account.id) throw refused('conflict', 'Someone else has to do that to your account')
  if (row.role !== 'user') mustBeSuperadmin(viewer)

  return row
}

const takeServerRight = (db: Database, account_id: string): void => {
  const theirs = db
    .select()
    .from(connection)
    .where(and(eq(connection.account_id, account_id), ne(connection.kind, 'phone')))
    .all()
  for (const { id, rights } of theirs) {
    db.update(connection)
      .set({ rights: rights.filter((right) => right !== 'server:write') })
      .where(eq(connection.id, id))
      .run()
  }
}

export const setUserRole = (
  db: Database,
  viewer: Viewer,
  { account_id, role }: { account_id: string; role: ServerRole },
): User => {
  mustBeSuperadmin(viewer)
  const row = found(db, account_id)
  if (role !== 'superadmin') keepOneSuperadmin(db, row)
  db.update(account).set({ role }).where(eq(account.id, account_id)).run()
  if (role !== 'superadmin') forgetLinksBy(db, account_id)
  if (role === 'user') takeServerRight(db, account_id)

  return userNow(db, account_id)
}

export const pauseUser = (db: Database, viewer: Viewer, account_id: string, { at }: Doing): User => {
  const row = inCareOf(db, viewer, account_id)
  if (row.paused_at === null) {
    db.update(account).set({ paused_at: at }).where(eq(account.id, account_id)).run()
    endOtherSessions(db, account_id)
    db.delete(deviceLink).where(eq(deviceLink.account_id, account_id)).run()
    forgetLinksBy(db, account_id)
    stopLinksForManyTo(db, account_id)
    markLinks(db, { account_id, from: 'in_step', state: 'waiting' }, { by: null, at })
  }

  return userNow(db, account_id)
}

export const resumeUser = (db: Database, viewer: Viewer, account_id: string): User => {
  inCareOf(db, viewer, account_id)
  db.update(account).set({ paused_at: null }).where(eq(account.id, account_id)).run()

  return userNow(db, account_id)
}

const guestsOf = (db: Database, list_id: string): string[] =>
  db
    .select({ id: listGuest.account_id })
    .from(listGuest)
    .where(eq(listGuest.list_id, list_id))
    .all()
    .map(({ id }) => id)

export const removeUser = (
  db: Database,
  viewer: Viewer,
  account_id: string,
  doing: Doing,
): { done: true } => {
  inCareOf(db, viewer, account_id)
  forgetLinksBy(db, account_id)
  stopLinksForManyTo(db, account_id)
  passOnHouseholds(db, account_id, doing)

  const own = db
    .select({ id: list.id })
    .from(list)
    .where(and(eq(list.made_by, account_id), isNull(list.household_id)))
    .all()
  for (const { id } of own) {
    if (guestsOf(db, id).length === 0) db.delete(list).where(eq(list.id, id)).run()
  }
  const seen = listsSeenBy(db, account_id).map(({ list: { id } }) => id)
  db.delete(invite).where(eq(invite.used_by, account_id)).run()
  db.delete(account).where(eq(account.id, account_id)).run()
  for (const id of seen) logList(db, id, doing)

  return { done: true }
}

export const makeSignInLink = (db: Database, viewer: Viewer, account_id: string, now: Date, doing: Doing) => {
  mustBeSuperadmin(viewer)
  const row = found(db, account_id)
  if (row.paused_at !== null) throw refused('conflict', 'The account is paused. Let it sign in again first')
  const link = makeLockedOutLink(db, account_id, viewer.account.id, now)
  if (account_id !== viewer.account.id) {
    giveNotice(db, { account_id, kind: 'sign_in_link_made', name: settingsOf(db).name }, doing)
  }

  return link
}
