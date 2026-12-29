import type { Me } from '@grotti/shared'

import { hasRight } from '@grotti/shared'
import { and, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'

import { picture } from '../db/schema.ts'
import { speaking } from './languages.ts'

const googlePictureOf = (db: Database, account_id: string): string | undefined =>
  db
    .select({ id: picture.id })
    .from(picture)
    .where(and(eq(picture.account_id, account_id), eq(picture.from, 'google')))
    .get()?.id

export const getMe = (db: Database, { account, rights, connection }: Viewer): Me => {
  const isOwn = hasRight(rights, 'account:write')

  return {
    id: account.id,
    name: account.name,
    email: isOwn ? account.email : null,
    ...speaking(db, account),
    role: isOwn ? account.role : null,
    app: connection?.name ?? null,
    rights: [...rights],
    picture: account.picture ?? undefined,
    ...(isOwn ? { picture_from: account.picture_from, google_picture: googlePictureOf(db, account.id) } : {}),
  }
}
