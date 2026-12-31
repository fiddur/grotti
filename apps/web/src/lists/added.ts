import type { Author, Deed, Item, Touch } from '@grotti/shared'

import { adderOf, doerOf } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { isLeft } from '../copy/shown.ts'
import { isPutOff } from './later.ts'
import { isMe, nameOf } from './words.ts'

export interface Untold {
  id: string
  by: Author
}

export interface AddedMeanwhile {
  began_at: string
  seen: number
  known: ReadonlySet<string>
  left: ReadonlySet<string>
  untold: readonly Untold[]
}

const idsOf = ({ id, also_ids }: Item): string[] => [id, ...also_ids]

const adding: readonly Deed[] = ['added', 'needs', 'kept']

const isAdding = ({ did }: Touch): boolean => adding.includes(did)

const newestAfter = <Known extends { seq: number }>(seen: number, all: Known[]): Known[] =>
  all.filter(({ seq }) => seq > seen).toSorted((one, other) => other.seq - one.seq)

const whoAddedSince = (item: Item, { list }: ShownList, before: AddedMeanwhile): Author | undefined => {
  const ids = idsOf(item)
  if (ids.some((id) => before.left.has(id))) return undefined
  const since = newestAfter(before.seen, item.touches)
  if (ids.every((id) => before.known.has(id)) && !since.some(({ did }) => did === 'needs')) return undefined
  const last = since.find(isAdding)
  const part = newestAfter(before.seen, item.parts).find(({ kind }) => kind !== 'need')

  return adderOf(last === undefined ? (part?.by ?? item.added_by) : doerOf(last), list.fed_by)
}

export const whoAdded = (here: Pick<Here, 'me' | 'say'>, by: Author): string =>
  isMe(here, by) && by.through !== null ? by.through : nameOf(here, by)

export const addedMeanwhile = (
  before: AddedMeanwhile | undefined,
  here: { me: Here['me']; copy: Pick<Here['copy'], 'seen'> },
  shown: ShownList,
  began_at: string | undefined,
): AddedMeanwhile | undefined => {
  if (began_at === undefined) return undefined
  const { items } = shown
  const ids = items.flatMap(idsOf)
  const toGet = items.filter((item) => isLeft(item) && item.kept === null && !isPutOff(item, began_at))
  const left = new Set(toGet.flatMap(idsOf))
  const { seen } = here.copy
  if (before?.began_at !== began_at) return { began_at, seen, known: new Set(ids), left, untold: [] }
  const untold = toGet.flatMap((item): Untold[] => {
    const told_of = before.untold.find(({ id }) => idsOf(item).includes(id))
    if (told_of !== undefined) return [{ id: item.id, by: told_of.by }]
    const by = whoAddedSince(item, shown, before)
    const isOwn = by === undefined || (isMe(here, by) && by.through === null)

    return isOwn ? [] : [{ id: item.id, by }]
  })

  return { began_at, seen, known: new Set([...before.known, ...ids]), left, untold }
}
