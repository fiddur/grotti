import type { Item } from '@grotti/shared'

import { and, eq, exists, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Doing } from './sight.ts'

import { item, itemPart, list } from '../db/schema.ts'
import { logChange } from './changes.ts'
import { readItems } from './items.ts'

const itemsNeeding = (db: Database, thing_id: string) =>
  db
    .select({ id: item.id, list_id: item.list_id, household_id: list.household_id })
    .from(item)
    .innerJoin(list, eq(list.id, item.list_id))
    .where(
      and(
        eq(item.thing_id, thing_id),
        isNull(item.removed_at),
        isNull(list.deleted_at),
        exists(
          db
            .select()
            .from(itemPart)
            .where(and(eq(itemPart.item_id, item.id), eq(itemPart.kind, 'need'))),
        ),
      ),
    )
    .all()

const whatIsLeft = ({ to_buy, enough }: Item): string => JSON.stringify([to_buy, enough])

export const changingToBuy = (
  db: Database,
  { at, by }: Doing,
  thing_id: string,
  change: () => void,
): void => {
  const needing = itemsNeeding(db, thing_id)
  if (needing.length === 0) {
    change()

    return
  }
  const leftIn = () =>
    new Map(
      readItems(
        db,
        needing.map(({ id }) => id),
        null,
      ).map((one) => [one.id, whatIsLeft(one)]),
    )
  const before = leftIn()
  change()
  const after = leftIn()

  for (const { id, ...where } of needing.filter((one) => before.get(one.id) !== after.get(one.id))) {
    const seq = logChange(db, { at, made_at: at, by, kind: 'item', object_id: id, ...where })
    db.update(item).set({ seq }).where(eq(item.id, id)).run()
  }
}
