import type { Change, Written } from '@grotti/shared'

import { max } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { change } from '../db/schema.ts'

export type NewChange = typeof change.$inferInsert

export const logChange = (db: Database, made: Omit<NewChange, 'seq'>): number =>
  db.insert(change).values(made).returning({ seq: change.seq }).get().seq

export const lastSeq = (db: Database): number =>
  db
    .select({ seq: max(change.seq) })
    .from(change)
    .get()?.seq ?? 0

export const writtenOf = (db: Database, changes: Change[]): Written => ({
  changes,
  seen: changes.length === 0 ? lastSeq(db) : Math.max(...changes.map(({ seq }) => seq)),
})

export const lastOfEach = (changes: readonly Change[]): Change[] =>
  [...new Map(changes.map((one) => [one.id, one])).values()].toSorted((one, other) => one.seq - other.seq)
