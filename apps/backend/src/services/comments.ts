import type { Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { isSamePerson } from '@grotti/shared'
import { eq } from 'drizzle-orm'

import type { SignedInCall } from '../gateway/handler.ts'

import { author, comment } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { asAuthor, authorOf } from './authors.ts'
import { changingEither } from './list-items.ts'
import { changeThing, writeItem } from './writes.ts'

export const addComment = (
  call: SignedInCall,
  { id = newId(), text, item_id, thing_id }: ReadInputOf<'add_comment'>,
): Written => {
  const { db } = call.deps
  const deed = { did: 'commented' as const, comment_id: id, text }

  return changingEither(
    call,
    { item_id, thing_id },
    {
      item: (from, itemId) => writeItem(db, call, from, { item_id: itemId, deed }),
      thing: (thingId) => changeThing(db, call, thingId, deed),
    },
  )
}

export const deleteComment = (call: SignedInCall, { comment_id }: ReadInputOf<'delete_comment'>): Written => {
  const { db } = call.deps
  const found = db
    .select({ comment, author })
    .from(comment)
    .innerJoin(author, eq(author.id, comment.by))
    .where(eq(comment.id, comment_id))
    .get()
  if (found === undefined) throw refused('not_found')

  const { item_id, thing_id } = found.comment
  const deed = { did: 'comment_deleted' as const, comment_id }
  const checkOwn = () => {
    if (!isSamePerson(asAuthor(found.author), asAuthor(authorOf(db, call)))) {
      throw refused('not_allowed', 'Only the one who wrote a comment can delete it')
    }
  }

  return changingEither(
    call,
    { item_id: item_id ?? undefined, thing_id: thing_id ?? undefined },
    {
      item: (from, itemId) => {
        checkOwn()

        return writeItem(db, call, from, { item_id: itemId, deed })
      },
      thing: (thingId) => {
        checkOwn()

        return changeThing(db, call, thingId, deed)
      },
    },
  )
}
