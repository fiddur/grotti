import { eq } from 'drizzle-orm'
import { randomInt } from 'node:crypto'

import type { Database } from '../db/client.ts'

import { setting } from '../db/schema.ts'

const KEY = 'setup_code'

const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

const four = () => Array.from({ length: 4 }, () => LETTERS.charAt(randomInt(LETTERS.length))).join('')

export const setupCode = (db: Database): string => {
  const kept = db.select().from(setting).where(eq(setting.key, KEY)).get()?.value
  if (kept !== undefined) return kept

  const made = `${four()}-${four()}`
  db.insert(setting).values({ key: KEY, value: made }).run()

  return made
}
