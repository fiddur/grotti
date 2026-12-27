import type { Database } from '../db/client.ts'

import { change } from '../db/schema.ts'

export type NewChange = typeof change.$inferInsert

export const logChange = (db: Database, made: Omit<NewChange, 'seq'>): number =>
  db.insert(change).values(made).returning({ seq: change.seq }).get().seq
