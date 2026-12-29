import type { Person } from '@grotti/shared'

import { and, asc, desc, eq, gt } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SeenList } from './access.ts'

import { author, change, shopping } from '../db/schema.ts'
import { peopleOn } from './people.ts'

const TICKING_FOR = 2 * 60 * 1000

export const SHOPPING_FOR = 3 * 60 * 60 * 1000

export interface Presence {
  here: Person[]
  ticking: Person | null
  shopping: Person[]
}

const tickersOn = (db: Database, list_id: string, now: Date): (string | null)[] =>
  db
    .select({ account_id: author.account_id })
    .from(change)
    .innerJoin(author, eq(author.id, change.by))
    .where(
      and(
        eq(change.list_id, list_id),
        eq(change.kind, 'item'),
        eq(change.did, 'ticked'),
        eq(author.kind, 'person'),
        gt(change.made_at, new Date(now.getTime() - TICKING_FOR).toISOString()),
      ),
    )
    .orderBy(desc(change.seq))
    .all()
    .map(({ account_id }) => account_id)

const lastDoneWhileShopping = (db: Database, list_id: string, account_id: string, began_at: string): number =>
  db
    .select({ made_at: change.made_at })
    .from(change)
    .innerJoin(author, eq(author.id, change.by))
    .where(
      and(
        eq(change.list_id, list_id),
        eq(author.kind, 'person'),
        eq(author.account_id, account_id),
        gt(change.made_at, began_at),
      ),
    )
    .orderBy(asc(change.made_at))
    .all()
    .map(({ made_at }) => Date.parse(made_at))
    .reduce((last, at) => (at - last < SHOPPING_FOR ? at : last), Date.parse(began_at))

const shoppersOn = (db: Database, list_id: string, now: Date): string[] =>
  db
    .select()
    .from(shopping)
    .where(eq(shopping.list_id, list_id))
    .orderBy(asc(shopping.began_at))
    .all()
    .filter(
      ({ account_id, began_at }) =>
        now.getTime() - lastDoneWhileShopping(db, list_id, account_id, began_at) < SHOPPING_FOR,
    )
    .map(({ account_id }) => account_id)

export const presenceOn = (
  { db, live }: Pick<Deps, 'db' | 'live'>,
  list: SeenList['list'],
  now: Date,
): Presence => {
  const open = new Set(live.openOn(list.id))
  const shoppers = shoppersOn(db, list.id, now)
  if (open.size === 0 && shoppers.length === 0) return { here: [], ticking: null, shopping: [] }

  const people = peopleOn(db, list)
  const here = people.filter(({ id }) => open.has(id))
  const [ticking = null] = tickersOn(db, list.id, now).flatMap(
    (account_id) => here.find(({ id }) => id === account_id) ?? [],
  )

  return {
    here,
    ticking,
    shopping: shoppers.flatMap((account_id) => people.find(({ id }) => id === account_id) ?? []),
  }
}
