import type { Item, ItemWrite } from '@grotti/shared'

import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { bought, needBought } from '../db/schema.ts'

export const needAgain = (
  db: Database,
  before: Item | undefined,
  { id, removed }: Item,
  did: ItemWrite['deed']['did'],
): void => {
  if (!before?.removed || removed !== null) return
  const boughtWithIt = eq(needBought.item_id, id)
  if (did === 'needs') {
    db.update(needBought).set({ item_id: null }).where(boughtWithIt).run()
    db.update(bought).set({ item_id: null }).where(eq(bought.item_id, id)).run()
  } else {
    db.delete(needBought).where(boughtWithIt).run()
    db.delete(bought).where(eq(bought.item_id, id)).run()
  }
}
