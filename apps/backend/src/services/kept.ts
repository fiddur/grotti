import type { Item, Kept, Thing } from '@grotti/shared'

import { doerOf, nameHere } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { Doing } from './sight.ts'

import { householdsSeen, listsSeenBy } from './access.ts'
import { dropNotices, giveNotice } from './notices.ts'

type About = { list_id: string; item_id: string } | { household_id: string; thing_id: string }

const sees = (db: Database, about: About, id: string): boolean =>
  'list_id' in about
    ? listsSeenBy(db, id, about.list_id).length > 0
    : householdsSeen(db, { account: { id }, connection: null }).some(
        ({ household }) => household.id === about.household_id,
      )

const involvedIn = ({ removal, because }: Kept): string[] => [
  ...new Set(
    [removal, ...because]
      .map(doerOf)
      .flatMap(({ kind, account_id }) => (kind === 'person' && account_id !== null ? [account_id] : [])),
  ),
]

type Held = Pick<Item | Thing, 'name' | 'kept'> & Pick<Item, 'name_here'>

export const tellAboutKept = (
  db: Database,
  about: About,
  before: Held | undefined,
  held: Held,
  doing: Doing,
): void => {
  const { kept } = held
  const earlier = before?.kept ?? null
  const isSame = earlier !== null && earlier.removal.seq === kept?.removal.seq
  if (!isSame) dropNotices(db, about, doing)
  if (kept === null) return

  const told = isSame ? involvedIn(earlier) : []
  const kind = 'item_id' in about ? 'item_kept' : 'thing_kept'
  for (const account_id of involvedIn(kept)) {
    if (!told.includes(account_id) && sees(db, about, account_id)) {
      giveNotice(db, { account_id, kind, name: nameHere(held), ...about }, doing)
    }
  }
}
