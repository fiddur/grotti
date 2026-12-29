import type { Author, Item } from '@grotti/shared'

import { adderOf, doerOf } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { isLeft } from '../copy/shown.ts'
import { isPutOff } from './later.ts'
import { isMe, nameOf } from './words.ts'

export interface AddedMeanwhile {
  began_at: string
  known: ReadonlySet<string>
  left: ReadonlySet<string>
  untold: readonly string[]
}

const idsOf = ({ id, also_ids }: Item): string[] => [id, ...also_ids]

const lastAdderOf = ({ parts, added_by }: Item, { list }: ShownList): Author => {
  const [last] = parts
    .filter(({ kind }) => kind !== 'total')
    .toSorted((one, other) => Date.parse(other.at) - Date.parse(one.at))

  return last === undefined
    ? adderOf(added_by, list.fed_by)
    : doerOf({ by: last.by, did: last.kind === 'need' ? 'needs' : 'added' })
}

export const whoAdded = (here: Pick<Here, 'me' | 'say'>, item: Item, shown: ShownList): string => {
  const by = lastAdderOf(item, shown)

  return isMe(here, by) && by.through !== null ? by.through : nameOf(here, by)
}

export const addedMeanwhile = (
  before: AddedMeanwhile | undefined,
  here: Pick<Here, 'me'>,
  shown: ShownList,
  began_at: string | undefined,
): AddedMeanwhile | undefined => {
  if (began_at === undefined) return undefined
  const { items } = shown
  const ids = items.flatMap(idsOf)
  const isToGet = (item: Item) => isLeft(item) && item.kept === null && !isPutOff(item, began_at)
  const left = new Set(items.filter(isToGet).flatMap(idsOf))
  if (before?.began_at !== began_at) return { began_at, known: new Set(ids), left, untold: [] }
  const isOwn = (by: Author) => isMe(here, by) && by.through === null
  const isNew = (item: Item) =>
    idsOf(item).some((id) => !before.known.has(id)) &&
    !idsOf(item).some((id) => before.left.has(id)) &&
    !isOwn(lastAdderOf(item, shown))
  const untold = items.filter(
    (item) => isToGet(item) && (idsOf(item).some((id) => before.untold.includes(id)) || isNew(item)),
  )

  return { began_at, known: new Set([...before.known, ...ids]), left, untold: untold.map(({ id }) => id) }
}
