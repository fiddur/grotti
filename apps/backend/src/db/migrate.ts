import { migrate } from 'drizzle-orm/node-sqlite/migrator'
import path from 'node:path'

import type { DbHandle } from './client.ts'

export const migrationsFolder = path.join(import.meta.dirname, '..', '..', 'drizzle')

export const runMigrations = ({ db, client }: DbHandle, folder: string = migrationsFolder): void => {
  // SQLite changes a column by rebuilding the table, and with foreign keys on the DROP deletes the children.
  client.exec('PRAGMA foreign_keys = OFF')
  try {
    migrate(db, { migrationsFolder: folder })

    const violations = client.prepare('PRAGMA foreign_key_check').all()
    if (violations.length > 0) {
      throw new Error(
        `Migration left ${violations.length} broken reference(s), first: ${JSON.stringify(violations[0])}`,
      )
    }
  } finally {
    client.exec('PRAGMA foreign_keys = ON')
  }
}
