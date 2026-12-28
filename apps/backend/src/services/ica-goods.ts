import { isInWordsOfIca, nameKey } from '@grotti/shared'
import { like } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SeenList } from './access.ts'

import { icaGood } from '../db/schema.ts'
import { askerFor } from './ica-accounts.ts'
import { linkOf } from './ica-links.ts'
import { goodsAtIca } from './ica.ts'
import { howWell } from './matching.ts'
import { putSetting, rawSetting, settingsOf } from './settings.ts'

const READ_AT = 'ica_goods_read_at'

const LASTS = 7 * 24 * 60 * 60 * 1000

const AT_ONCE = 500

const piecesOf = <One>(all: readonly One[]): One[][] =>
  Array.from({ length: Math.ceil(all.length / AT_ONCE) }, (_, at) =>
    all.slice(at * AT_ONCE, (at + 1) * AT_ONCE),
  )

export const goodsAreOld = (db: Database, now: Date): boolean => {
  const read_at = rawSetting(db, READ_AT)

  return read_at === undefined || now.getTime() - Date.parse(read_at) > LASTS
}

export const readGoods = async (deps: Parameters<typeof askerFor>[0], account_id: string): Promise<void> => {
  const { db, now } = deps
  const names = await goodsAtIca(askerFor(deps, account_id))
  const goods = new Map(names.map((name) => [nameKey(name), { name_key: nameKey(name), name }]))
  db.transaction(
    () => {
      db.delete(icaGood).run()
      for (const some of piecesOf([...goods.values()])) db.insert(icaGood).values(some).run()
      putSetting(db, READ_AT, now().toISOString())
    },
    { behavior: 'immediate' },
  )
}

export const goodsLike = (db: Database, written: string, most: number): string[] => {
  const wanted = nameKey(written)
  if (wanted === '' || !settingsOf(db).ica_on) return []

  return db
    .select()
    .from(icaGood)
    .where(like(icaGood.name_key, `%${wanted.replaceAll(/[%_]/g, '_')}%`))
    .all()
    .map(({ name, name_key }) => ({ name, name_key, fits: howWell([name_key], wanted) }))
    .filter(({ fits }) => fits > 0)
    .toSorted(
      (one, other) =>
        other.fits - one.fits ||
        one.name.length - other.name.length ||
        one.name.localeCompare(other.name, 'sv'),
    )
    .slice(0, most)
    .map(({ name }) => name)
}

export const goodsForList = (db: Database, list: SeenList['list'], written: string, most: number): string[] =>
  isInWordsOfIca(list.lang) && linkOf(db, list.id) !== undefined ? goodsLike(db, written, most) : []
