import type { Lang, Me, ServerRole } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { and, count, eq, isNull, lt, or } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Doing } from './sight.ts'

import { account, author, list, listGuest, member } from '../db/schema.ts'
import { newId } from '../tokens.ts'
import { getMe } from './me.ts'
import { logHousehold, logList } from './sight.ts'

export type AccountRow = typeof account.$inferSelect

export const hasAccounts = (db: Database): boolean =>
  (db.select({ accounts: count() }).from(account).get()?.accounts ?? 0) > 0

export const accountById = (db: Database, id: string): AccountRow | undefined =>
  db.select().from(account).where(eq(account.id, id)).get()

export const openAccount = (
  db: Database,
  {
    id = newId(),
    name,
    lang,
    email = null,
    role = 'user',
  }: { id?: string; name: string; lang: Lang; email?: string | null; role?: ServerRole },
  at: string,
): string => {
  db.insert(account).values({ id, name, email, role, lang, created_at: at, last_here_at: at }).run()

  return id
}

const HERE_FOR = 5 * 60 * 1000

export const noteHere = (db: Database, account_id: string, now: Date): void => {
  const before = new Date(now.getTime() - HERE_FOR).toISOString()
  db.update(account)
    .set({ last_here_at: now.toISOString() })
    .where(
      and(eq(account.id, account_id), or(isNull(account.last_here_at), lt(account.last_here_at, before))),
    )
    .run()
}

export const tellWhereSeen = (db: Database, account_id: string, doing: Doing): void => {
  const households = db.select().from(member).where(eq(member.account_id, account_id)).all()
  for (const { household_id } of households) logHousehold(db, household_id, doing)

  const alone = db
    .select({ id: list.id })
    .from(list)
    .where(and(eq(list.made_by, account_id), isNull(list.household_id)))
    .all()
  const shared = db
    .select({ id: listGuest.list_id })
    .from(listGuest)
    .where(eq(listGuest.account_id, account_id))
    .all()
  for (const { id } of [...alone, ...shared]) logList(db, id, doing)
}

export const updateMe = (
  db: Database,
  viewer: Viewer,
  { name, lang }: ReadInputOf<'update_me'>,
  doing: Doing,
): Me => {
  const { id } = viewer.account
  if (name !== undefined || lang !== undefined) {
    db.update(account).set({ name, lang }).where(eq(account.id, id)).run()
  }
  if (name !== undefined && name !== viewer.account.name) {
    db.update(author)
      .set({ name })
      .where(and(eq(author.account_id, id), eq(author.kind, 'person')))
      .run()
    tellWhereSeen(db, id, doing)
  }

  return getMe({
    ...viewer,
    account: { ...viewer.account, name: name ?? viewer.account.name, lang: lang ?? viewer.account.lang },
  })
}
