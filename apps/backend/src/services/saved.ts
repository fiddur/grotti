import type { Author, Comment, Kept, Removal, Touch } from '@grotti/shared'

import { eq, inArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { author, comment, touch } from '../db/schema.ts'
import { newId } from '../tokens.ts'
import { asAuthor } from './authors.ts'

export type Target = { item_id: string } | { thing_id: string }

export const groupBy = <Row>(
  rows: readonly Row[],
  keyOf: (row: Row) => string | null,
): Map<string, Row[]> => {
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const key = keyOf(row)
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), row])
  }

  return groups
}

export type FindAuthor = (id: string) => Author

export const authorsById = (db: Database, ids: readonly (string | null)[]): FindAuthor => {
  const wanted = [...new Set(ids.flatMap((id) => id ?? []))]
  const rows = db.select().from(author).where(inArray(author.id, wanted)).all()
  const known = new Map(rows.map((row) => [row.id, asAuthor(row)]))

  return (id) => {
    const found = known.get(id)
    if (found === undefined) throw new Error(`There is no author ${id}`)

    return found
  }
}

type TouchRow = typeof touch.$inferSelect
type CommentRow = typeof comment.$inferSelect

export const touchesOn = (db: Database, on: 'item_id' | 'thing_id', ids: readonly string[]): TouchRow[] =>
  db
    .select()
    .from(touch)
    .where(inArray(touch[on], [...ids]))
    .orderBy(touch.at, touch.by, touch.place_id, touch.seq)
    .all()

export const commentsOn = (db: Database, on: 'item_id' | 'thing_id', ids: readonly string[]): CommentRow[] =>
  db
    .select()
    .from(comment)
    .where(inArray(comment[on], [...ids]))
    .orderBy(comment.at, comment.id)
    .all()

export const asTouch = (
  { seq, by, at, did, amount, unit, text, place_id }: TouchRow,
  find: FindAuthor,
): Touch => ({ seq, by: find(by), at, did, amount, unit, text, place_id })

export const asComment = ({ id, seq, by, at, text }: CommentRow, find: FindAuthor): Comment => ({
  id,
  seq,
  by: find(by),
  at,
  text,
})

const matches = (table: typeof touch | typeof comment, target: Target) =>
  'item_id' in target ? eq(table.item_id, target.item_id) : eq(table.thing_id, target.thing_id)

export const saveTouches = (db: Database, target: Target, touches: readonly Touch[]): void => {
  db.delete(touch).where(matches(touch, target)).run()
  for (const { by, ...rest } of touches) {
    db.insert(touch)
      .values({ id: newId(), ...target, ...rest, by: by.id })
      .run()
  }
}

export const saveComments = (db: Database, target: Target, comments: readonly Comment[]): void => {
  const kept = new Set(comments.map(({ id }) => id))
  const saved = db.select({ id: comment.id }).from(comment).where(matches(comment, target)).all()
  for (const { id } of saved) {
    if (!kept.has(id)) db.delete(comment).where(eq(comment.id, id)).run()
  }

  const known = new Set(saved.map(({ id }) => id))
  for (const { by, ...rest } of comments.filter(({ id }) => !known.has(id))) {
    db.insert(comment)
      .values({ ...target, ...rest, by: by.id })
      .run()
  }
}

export const heldColumns = ({
  kept,
  removed,
  removals,
}: {
  kept: Kept | null
  removed: Removal | null
  removals: Removal[]
}) => ({ kept, removed, removals, removed_at: removed?.at ?? null })
