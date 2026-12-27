import type { Right } from '@grotti/shared'

import { hasRight } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { notice } from '../db/schema.ts'
import type { Seeing } from './access.ts'

import { deletedLists, householdsSeen, listsSeen } from './access.ts'

type About = Pick<typeof notice.$inferSelect, 'kind' | 'list_id' | 'household_id'>

export const mayRead = (
  db: Database,
  seeing: Seeing & { rights: readonly Right[] },
): ((row: About) => boolean) => {
  const may = (right: Right) => hasRight(seeing.rights, right)
  const isOwnApp = may('account:write')
  const lists = new Set(may('lists:read') ? listsSeen(db, seeing).map(({ list: { id } }) => id) : [])
  const deleted = new Set(isOwnApp ? deletedLists(db, seeing).map(({ list: { id } }) => id) : [])
  const households = new Set(
    may('pantry:read') ? householdsSeen(db, seeing).map(({ household: { id } }) => id) : [],
  )

  return ({ kind, list_id, household_id }) => {
    if (list_id !== null) {
      return lists.has(list_id) || (kind === 'deleted_list_changed' && deleted.has(list_id))
    }

    return household_id === null ? isOwnApp : households.has(household_id)
  }
}
