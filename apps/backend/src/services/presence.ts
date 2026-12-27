import type { Person } from '@grotti/shared'

import { and, desc, eq, gt } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SeenList } from './access.ts'

import { author, change } from '../db/schema.ts'
import { peopleOn } from './people.ts'

const TICKING_FOR = 2 * 60 * 1000

export interface Presence {
  here: Person[]
  ticking: Person | null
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

export const presenceOn = (
  { db, live }: Pick<Deps, 'db' | 'live'>,
  list: SeenList['list'],
  now: Date,
): Presence => {
  const open = new Set(live.openOn(list.id))
  if (open.size === 0) return { here: [], ticking: null }

  const here = peopleOn(db, list).filter(({ id }) => open.has(id))
  const [ticking = null] = tickersOn(db, list.id, now).flatMap(
    (account_id) => here.find(({ id }) => id === account_id) ?? [],
  )

  return { here, ticking }
}
