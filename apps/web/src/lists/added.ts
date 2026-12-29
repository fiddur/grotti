import type { Item } from '@grotti/shared'

import { adderOf } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { isLeft } from '../copy/shown.ts'
import { isPutOff } from './later.ts'
import { isMe } from './words.ts'

export interface AddedMeanwhile {
  began_at: string
  known: ReadonlySet<string>
  untold: readonly string[]
}

const isIn = ({ id, also_ids }: Item, has: (id: string) => boolean): boolean => has(id) || also_ids.some(has)

export const addedMeanwhile = (
  before: AddedMeanwhile | undefined,
  here: Pick<Here, 'me'>,
  { items, list }: ShownList,
  began_at: string | undefined,
): AddedMeanwhile | undefined => {
  if (began_at === undefined) return undefined
  const ids = items.map(({ id }) => id)
  if (before?.began_at !== began_at) return { began_at, known: new Set(ids), untold: [] }
  const isNew = (item: Item) =>
    !isIn(item, (id) => before.known.has(id)) && !isMe(here, adderOf(item.added_by, list.fed_by))
  const untold = items.filter(
    (item) =>
      (isIn(item, (id) => before.untold.includes(id)) || isNew(item)) &&
      isLeft(item) &&
      item.kept === null &&
      !isPutOff(item, began_at),
  )

  return { began_at, known: new Set([...before.known, ...ids]), untold: untold.map(({ id }) => id) }
}
