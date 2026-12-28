import type { Change, Written } from '@grotti/shared'

import { min, sql } from 'drizzle-orm'
import { z } from 'zod'

import type { Database } from '../db/client.ts'

import { change } from '../db/schema.ts'

export type NewChange = typeof change.$inferInsert

export const logChange = (db: Database, made: Omit<NewChange, 'seq'>): number =>
  db.insert(change).values(made).returning({ seq: change.seq }).get().seq

export const NOTHING = { item: null, thing: null, list: null, household: null, notice: null }

const CounterSchema = z.object({ seq: z.int() }).optional()

export const lastSeq = (db: Database): number =>
  CounterSchema.parse(db.get(sql`select seq from sqlite_sequence where name = 'change'`))?.seq ?? 0

export const oldestSeq = (db: Database): number =>
  db
    .select({ seq: min(change.seq) })
    .from(change)
    .get()?.seq ?? lastSeq(db) + 1

export const writtenOf = (changes: Change[]): Written => ({
  changes,
  seen: Math.max(0, ...changes.map(({ seq }) => seq)),
})

export const lastOfEach = (changes: readonly Change[]): Change[] =>
  [...new Map(changes.map((one) => [one.id, one])).values()].toSorted((one, other) => one.seq - other.seq)
