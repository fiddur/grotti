import { drizzle } from 'drizzle-orm/node-sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export interface DbHandle {
  db: ReturnType<typeof drizzle>
  client: DatabaseSync
  close: () => void
}

const IN_MEMORY = ':memory:'

export const createDb = (file: string): DbHandle => {
  if (file !== IN_MEMORY) mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })

  const client = new DatabaseSync(file)
  client.exec('PRAGMA foreign_keys = ON')
  client.exec('PRAGMA busy_timeout = 5000')
  client.exec('PRAGMA temp_store = MEMORY')

  if (file !== IN_MEMORY) {
    client.exec('PRAGMA journal_mode = WAL')
    client.exec('PRAGMA synchronous = NORMAL')
  }

  return { db: drizzle({ client }), client, close: () => client.close() }
}

export type Database = DbHandle['db']
