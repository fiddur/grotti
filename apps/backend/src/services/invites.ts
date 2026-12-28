import type { Invite, InviteOffer, InviteTarget, Lang } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { sayIn } from '@grotti/shared'
import { and, count, desc, eq, gt, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Mail } from './mail.ts'
import type { Doing } from './sight.ts'

import { account, author, household, invite, item, list, listGuest, member } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { mintToken, newId } from '../tokens.ts'
import { householdRun, listSeen, listsSeenBy, mustHave } from './access.ts'
import { asAuthor, authorOfAccount } from './authors.ts'
import { joinHousehold } from './households.ts'
import { langOf } from './languages.ts'
import { linkTo, mailServerOf, settingsOf } from './settings.ts'
import { changingSight, logList } from './sight.ts'

const DAY = 24 * 60 * 60 * 1000

const LASTS = 7 * DAY

const MOST_MAILS_AN_HOUR = 30

type InviteRow = typeof invite.$inferSelect

export type Target =
  | { to: 'server'; household_id?: undefined; list_id?: undefined }
  | { to: 'household'; household_id: string; list_id?: undefined }
  | { to: 'list'; list_id: string; household_id?: undefined }

const targetOf = (named: {
  to: InviteTarget
  household_id?: string | null
  list_id?: string | null
}): Target => {
  const { to } = named
  const household_id = named.household_id ?? undefined
  const list_id = named.list_id ?? undefined
  if (to === 'server' && household_id === undefined && list_id === undefined) return { to }
  if (to === 'household' && household_id !== undefined && list_id === undefined) return { to, household_id }
  if (to === 'list' && list_id !== undefined && household_id === undefined) return { to, list_id }

  throw refused(
    'bad_request',
    'Give household_id for a household, list_id for a list and neither for the server',
  )
}

const mayInvite = (db: Database, viewer: Viewer, target: Target): { sees_all: boolean } => {
  if (target.to === 'server') {
    mustHave(viewer, 'server:write')

    return { sees_all: true }
  }
  if (target.to === 'household') {
    householdRun(db, viewer, target.household_id)

    return { sees_all: true }
  }
  mustHave(viewer, 'lists:write')

  return { sees_all: listSeen(db, viewer, target.list_id).can_manage }
}

const nameOf = (db: Database, target: Target): string => {
  if (target.to === 'household') {
    return db.select().from(household).where(eq(household.id, target.household_id)).get()?.name ?? ''
  }
  if (target.to === 'list') {
    return db.select().from(list).where(eq(list.id, target.list_id)).get()?.name ?? ''
  }

  return settingsOf(db).name
}

const couldStillMake = (db: Database, row: InviteRow): boolean => {
  const maker = db
    .select()
    .from(account)
    .where(eq(account.id, row.made_by ?? ''))
    .get()
  if (maker === undefined || maker.paused_at !== null) return false
  if (row.to === 'server') return maker.role !== 'user'
  if (row.list_id !== null) return listsSeenBy(db, maker.id, row.list_id).length > 0

  return (
    db
      .select()
      .from(member)
      .where(
        and(
          eq(member.household_id, row.household_id ?? ''),
          eq(member.account_id, maker.id),
          eq(member.role, 'runs'),
        ),
      )
      .get() !== undefined
  )
}

const workingWhere = (now: Date) => and(gt(invite.expires_at, now.toISOString()), isNull(invite.used_at))

export const workingInvite = (db: Database, token_hash: string, now: Date): InviteRow => {
  const found = db
    .select()
    .from(invite)
    .where(and(eq(invite.token_hash, token_hash), workingWhere(now)))
    .get()
  if (found === undefined || !couldStillMake(db, found)) {
    throw refused('not_found', 'The invitation does not work any more')
  }

  return found
}

const described = (db: Database, row: InviteRow): Invite => {
  const maker = db
    .select()
    .from(author)
    .where(
      and(
        eq(author.account_id, row.made_by ?? ''),
        eq(author.kind, 'person'),
        isNull(author.app_key),
        isNull(author.outside_id),
      ),
    )
    .get()

  return {
    id: row.id,
    to: row.to,
    household_id: row.household_id,
    list_id: row.list_id,
    name: nameOf(db, targetOf(row)),
    email: row.email,
    made_by: maker === undefined ? null : asAuthor(maker),
    made_at: row.created_at,
    expires_at: row.expires_at,
    used_by: null,
    for_many: row.for_many,
  }
}

const invitation = (
  db: Database,
  { target, to, url, lang, who }: { target: Target; to: string; url: string; lang: Lang; who: string },
): Mail => {
  const say = sayIn(lang)
  const server = settingsOf(db).name
  const what = say(`mail_invited_to_${target.to}`, { who, name: nameOf(db, target), server })

  return { to, subject: what, text: say('mail_invited', { what, server, url, who }) }
}

export const createInvite = async (
  deps: Deps,
  viewer: Viewer,
  {
    email,
    lang = langOf(deps.db, viewer.account),
    for_many = false,
    ...wanted
  }: ReadInputOf<'create_invite'>,
  now: Date,
) => {
  const { db, attempts, send_mail } = deps
  const target = targetOf(wanted)
  if (for_many && (target.to !== 'household' || email !== undefined)) {
    throw refused('bad_request', 'Only a link to a household can be for many, and not one sent by email')
  }
  const permit = () => {
    mayInvite(db, viewer, target)
    if (target.to === 'server' && settingsOf(db).who_can_join === 'nobody') {
      throw refused('conflict', 'The server takes no new people. Change that in its settings first')
    }
  }
  permit()

  const { token, token_hash } = mintToken()
  const url = linkTo(db, '/join', token)

  const send = async (): Promise<boolean> => {
    const server = mailServerOf(deps)
    if (email === undefined || server === undefined) return false
    if (attempts.add(`invitation mail ${viewer.account.id}`, 60) > MOST_MAILS_AN_HOUR) {
      throw refused('too_many', 'Too many invitations by email. Try again in an hour, or share the link')
    }
    const mail = invitation(db, { target, to: email, url, lang, who: viewer.account.name })

    return send_mail(server, mail).then(
      () => true,
      () => false,
    )
  }
  const emailed = await send()

  return () => {
    permit()
    authorOfAccount(db, viewer.account)
    const row = db
      .insert(invite)
      .values({
        id: newId(),
        token_hash,
        ...target,
        email,
        for_many,
        made_by: viewer.account.id,
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + LASTS).toISOString(),
      })
      .returning()
      .get()

    return { invite: described(db, row), url, token, emailed }
  }
}

const sameTarget = (target: Target) =>
  and(
    eq(invite.to, target.to),
    target.to === 'household' ? eq(invite.household_id, target.household_id) : undefined,
    target.to === 'list' ? eq(invite.list_id, target.list_id) : undefined,
  )

export const listInvites = (
  db: Database,
  viewer: Viewer,
  { household_id, list_id }: ReadInputOf<'list_invites'>,
  now: Date,
) => {
  const to = household_id === undefined ? (list_id === undefined ? 'server' : 'list') : 'household'
  const target = targetOf({ to, household_id, list_id })
  const { sees_all } = mayInvite(db, viewer, target)

  return {
    invites: db
      .select()
      .from(invite)
      .where(and(sameTarget(target), workingWhere(now)))
      .orderBy(desc(invite.created_at))
      .all()
      .filter((row) => (sees_all || row.made_by === viewer.account.id) && couldStillMake(db, row))
      .map((row) => described(db, row)),
  }
}

export const revokeInvite = (db: Database, viewer: Viewer, invite_id: string): { done: true } => {
  const found = db.select().from(invite).where(eq(invite.id, invite_id)).get()
  if (found === undefined) throw refused('not_found')
  const { sees_all } = mayInvite(db, viewer, targetOf(found))
  if (!sees_all && found.made_by !== viewer.account.id) throw refused('not_found')
  db.delete(invite).where(eq(invite.id, invite_id)).run()

  return { done: true }
}

const isIn = (db: Database, target: Target, account_id: string): boolean => {
  if (target.to === 'server') return true
  if (target.to === 'list') return listsSeenBy(db, account_id, target.list_id).length > 0

  return (
    db
      .select()
      .from(member)
      .where(and(eq(member.household_id, target.household_id), eq(member.account_id, account_id)))
      .get() !== undefined
  )
}

export const readInvite = (
  db: Database,
  { token_hash, account_id }: { token_hash: string; account_id: string | undefined },
  now: Date,
): InviteOffer => {
  const row = workingInvite(db, token_hash, now)
  const maker = db
    .select({ id: account.id, name: account.name })
    .from(account)
    .where(eq(account.id, row.made_by ?? ''))
    .get()
  const items =
    row.list_id === null
      ? undefined
      : db
          .select({ items: count() })
          .from(item)
          .where(and(eq(item.list_id, row.list_id), isNull(item.removed_at)))
          .get()

  return {
    to: row.to,
    name: nameOf(db, targetOf(row)),
    made_by: maker ?? null,
    item_count: items?.items ?? null,
    expires_at: row.expires_at,
    is_in: account_id !== undefined && isIn(db, targetOf(row), account_id),
  }
}

export interface Joining {
  account_id: string
  is_new: boolean
}

const letIn = (db: Database, target: Target, account_id: string, doing: Doing): boolean => {
  if (target.to === 'server' || isIn(db, target, account_id)) return false
  if (target.to === 'household') {
    joinHousehold(db, { household_id: target.household_id, account_id }, doing)

    return true
  }

  const { list_id } = target
  changingSight(db, [account_id], doing, () =>
    db.insert(listGuest).values({ list_id, account_id, joined_at: doing.at }).run(),
  )
  logList(db, list_id, doing)

  return true
}

export const acceptInvite = (
  db: Database,
  { token_hash, account_id, is_new }: { token_hash: string } & Joining,
  now: Date,
  doing: Doing,
) => {
  const row = workingInvite(db, token_hash, now)
  const has_joined = letIn(db, targetOf(row), account_id, doing) || is_new
  if (has_joined && !row.for_many) {
    db.update(invite)
      .set({ used_at: now.toISOString(), used_by: account_id })
      .where(eq(invite.id, row.id))
      .run()
  }

  return { to: row.to, household_id: row.household_id, list_id: row.list_id }
}
