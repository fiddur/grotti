import type { Item, ItemWrite } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { and, eq, inArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { bought, itemPart, needBought } from '../db/schema.ts'

const boughtForNeedsOf = (db: Database, item_id: string, { parts }: Item): string[] => {
  const ids = parts.filter(({ kind }) => kind === 'need').map(({ id }) => id)

  return db
    .select({ id: needBought.id, part_id: itemPart.id })
    .from(needBought)
    .leftJoin(
      itemPart,
      and(eq(itemPart.need_set_id, needBought.need_set_id), eq(itemPart.need_key, needBought.need_key)),
    )
    .where(eq(needBought.item_id, item_id))
    .all()
    .filter(({ part_id }) => part_id === null || ids.includes(part_id))
    .map(({ id }) => id)
}

export const needAgain = (
  db: Database,
  item_id: string,
  back: 'all of it' | readonly Item[],
  did: ItemWrite['deed']['did'],
): void => {
  const isIt = [eq(needBought.item_id, item_id), eq(bought.item_id, item_id)] as const
  const all =
    back === 'all of it'
      ? [isIt]
      : back.map(
          (half) =>
            [
              inArray(needBought.id, boughtForNeedsOf(db, item_id, half)),
              and(isIt[1], eq(bought.name_key, nameKey(half.name))),
            ] as const,
        )
  for (const [needs, purchases] of all) {
    if (did === 'needs') {
      db.update(needBought).set({ item_id: null }).where(needs).run()
      db.update(bought).set({ item_id: null }).where(purchases).run()
    } else {
      db.delete(needBought).where(needs).run()
      db.delete(bought).where(purchases).run()
    }
  }
}
