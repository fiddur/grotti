import type { Me } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { and, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { PictureType } from './picture-kind.ts'
import type { Doing } from './sight.ts'

import { account, picture } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { accountById, tellWhereSeen } from './accounts.ts'
import { getMe } from './me.ts'
import { pictureKind } from './picture-kind.ts'

type PictureRow = typeof picture.$inferSelect

const MOST_BYTES = 300_000

const MOST_ACROSS = 1024

const PATIENCE = 3000

interface Image {
  type: PictureType
  content: Buffer
}

const imageIn = (content: Buffer): Image | undefined => {
  if (content.length > MOST_BYTES) return undefined
  const kind = pictureKind(content)
  if (kind === undefined) return undefined
  const { type, width, height } = kind

  return Math.min(width, height) > 0 && Math.max(width, height) <= MOST_ACROSS ? { type, content } : undefined
}

export const pictureById = (db: Database, id: string): PictureRow | undefined =>
  db.select().from(picture).where(eq(picture.id, id)).get()

const pictureOf = (db: Database, account_id: string, from: PictureRow['from']): PictureRow | undefined =>
  db
    .select()
    .from(picture)
    .where(and(eq(picture.account_id, account_id), eq(picture.from, from)))
    .get()

const forget = (db: Database, account_id: string, from: PictureRow['from']): void => {
  db.delete(picture)
    .where(and(eq(picture.account_id, account_id), eq(picture.from, from)))
    .run()
}

const save = (db: Database, account_id: string, from: PictureRow['from'], image: Image): void => {
  if (pictureOf(db, account_id, from)?.content.equals(image.content)) return
  forget(db, account_id, from)
  db.insert(picture)
    .values({ id: newId(), account_id, from, ...image })
    .run()
}

const showRight = (db: Database, account_id: string, doing: Doing): void => {
  const found = accountById(db, account_id)
  if (found === undefined) return
  const { picture: shown, picture_from } = found
  const right = picture_from === 'letter' ? null : (pictureOf(db, account_id, picture_from)?.id ?? null)
  if (right === shown) return

  if (shown !== null) db.update(picture).set({ id: newId() }).where(eq(picture.id, shown)).run()
  db.update(account).set({ picture: right }).where(eq(account.id, account_id)).run()
  tellWhereSeen(db, account_id, doing)
}

const meNow = (db: Database, viewer: Viewer): Me =>
  getMe(db, { ...viewer, account: accountById(db, viewer.account.id) ?? viewer.account })

export const setPicture = (
  db: Database,
  viewer: Viewer,
  { image }: ReadInputOf<'set_picture'>,
  doing: Doing,
): Me => {
  const found = imageIn(Buffer.from(image, 'base64'))
  if (found === undefined) {
    throw refused('bad_request', 'It has to be a JPEG or PNG of at most 1024 × 1024 pixels and 300 kB')
  }
  const { id } = viewer.account
  save(db, id, 'own', found)
  db.update(account).set({ picture_from: 'own' }).where(eq(account.id, id)).run()
  showRight(db, id, doing)

  return meNow(db, viewer)
}

export const choosePicture = (
  db: Database,
  viewer: Viewer,
  { from }: ReadInputOf<'choose_picture'>,
  doing: Doing,
): Me => {
  const { id } = viewer.account
  forget(db, id, 'own')
  db.update(account).set({ picture_from: from }).where(eq(account.id, id)).run()
  showRight(db, id, doing)

  return meNow(db, viewer)
}

const inFullSize = (address: string): URL => new URL(address.replace(/=s\d+(-c)?$/, '=s256-c'))

export const askGooglePicture = async (
  { ask_outside }: Pick<Deps, 'ask_outside'>,
  address: string,
): Promise<Image> => {
  const { status, content } = await ask_outside(inFullSize(address), {
    limit: MOST_BYTES,
    patience: PATIENCE,
    headers: { accept: 'image/jpeg, image/png' },
  })

  const image = status === 200 && content !== undefined ? imageIn(content) : undefined
  if (image === undefined) throw new Error(`Google answered ${status} without a picture that Grotti can use`)

  return image
}

export const saveGooglePicture = (db: Database, account_id: string, image: Image, doing: Doing): void => {
  save(db, account_id, 'google', image)
  showRight(db, account_id, doing)
}

export const forgetGooglePicture = (db: Database, account_id: string, doing: Doing): void => {
  forget(db, account_id, 'google')
  showRight(db, account_id, doing)
}
