import { eq } from 'drizzle-orm'
import { randomInt, timingSafeEqual } from 'node:crypto'

import type { Database } from '../db/client.ts'

import { setting } from '../db/schema.ts'
import { digestOf } from '../tokens.ts'

const KEY = 'setup_code'

const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

const four = () => Array.from({ length: 4 }, () => LETTERS.charAt(randomInt(LETTERS.length))).join('')

export const newCode = (): string => `${four()}-${four()}`

export const plainCode = (typed: string): string => typed.toUpperCase().replaceAll(/[^A-Z0-9]/g, '')

export const setupCode = (db: Database): string => {
  const kept = db.select().from(setting).where(eq(setting.key, KEY)).get()?.value
  if (kept !== undefined) return kept

  const made = newCode()
  db.insert(setting).values({ key: KEY, value: made }).run()

  return made
}

export const isSetupCode = (db: Database, typed: string): boolean =>
  timingSafeEqual(Buffer.from(digestOf(plainCode(typed))), Buffer.from(digestOf(plainCode(setupCode(db)))))

export const forgetSetupCode = (db: Database): void => {
  db.delete(setting).where(eq(setting.key, KEY)).run()
}
