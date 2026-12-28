import type { Item, Purchase } from '@grotti/shared'

import { leftOfEachNeed, nameKey } from '@grotti/shared'
import { and, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { bought, itemPart, needBought } from '../db/schema.ts'
import { newId } from '../tokens.ts'
import { authorOf } from './authors.ts'
import { readThings } from './things.ts'

type ListRow = Pick<SeenList['list'], 'id' | 'household_id' | 'made_by'>

export interface NeedOf extends Purchase {
  need_set_id: string | null
  need_key: string | null
}

export const leftOfThese = (
  db: Database,
  needs: readonly NeedOf[],
  thing_id: string | null,
  counts: (purchase: Purchase) => boolean = () => true,
): Purchase[][] => {
  const [home] = thing_id === null ? [] : readThings(db, [thing_id])
  const boughtFor = ({ need_set_id, need_key }: NeedOf) =>
    db
      .select()
      .from(needBought)
      .where(and(eq(needBought.need_set_id, need_set_id ?? ''), eq(needBought.need_key, need_key ?? '')))
      .all()
      .filter(counts)

  return leftOfEachNeed(
    needs.map((need) => ({ amount: need.amount, unit: need.unit, bought: boughtFor(need) })),
    { stock: home?.removed === null ? home.stock : [], grams_per_dl: home?.grams_per_dl ?? null },
  )
}

export const settleNeeds = (
  db: Database,
  call: SignedInCall,
  { id, thing_id, parts }: Item,
  isSettled: (part_id: string) => boolean = () => true,
): void => {
  const by = authorOf(db, call).id
  const { at } = call.made
  const needs = db
    .select()
    .from(itemPart)
    .where(and(eq(itemPart.item_id, id), eq(itemPart.kind, 'need')))
    .orderBy(itemPart.at, itemPart.id)
    .all()
  const left = leftOfThese(db, needs, thing_id)
  const mine = new Set(parts.map((part) => part.id))

  for (const [place, { id: part_id, need_set_id, need_key }] of needs.entries()) {
    if (need_set_id === null || need_key === null) continue
    if (!mine.has(part_id) || !isSettled(part_id)) continue
    for (const one of left[place] ?? []) {
      db.insert(needBought)
        .values({ id: newId(), need_set_id, need_key, item_id: id, by, at, ...one })
        .run()
    }
  }
}

export const noteBought = (
  db: Database,
  call: SignedInCall,
  { id: list_id, household_id, made_by }: ListRow,
  item: Item,
  { settles_needs }: { settles_needs: boolean },
): void => {
  const { name, thing_id } = item
  const whose = household_id === null ? { account_id: made_by } : { household_id }
  if (household_id !== null || made_by !== null) {
    db.insert(bought)
      .values({
        id: newId(),
        list_id,
        ...whose,
        thing_id,
        name,
        name_key: nameKey(name),
        item_id: item.id,
        at: call.made.at,
      })
      .run()
  }
  if (settles_needs) settleNeeds(db, call, item)
}
