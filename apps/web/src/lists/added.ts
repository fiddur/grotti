import type { Author, Item, Touch } from '@grotti/shared'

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
  seq: number
  known: ReadonlySet<string>
  left: ReadonlySet<string>
  untold: readonly Untold[]
}

const idsOf = ({ id, also_ids }: Item): string[] => [id, ...also_ids]

const isAdding = ({ did }: Touch): boolean => did === 'added' || did === 'needs'

const whoCameBackWith = (item: Item, before: AddedMeanwhile): Author | undefined => {
  const isKnown = idsOf(item).every((id) => before.known.has(id))
  const since = item.touches
    .filter(({ seq }) => seq > before.seq)
    .toSorted((one, other) => other.seq - one.seq)
  if (isKnown && !since.some(({ did }) => did === 'needs')) return undefined
  const last = since.find(isAdding) ?? since[0]

  return last === undefined ? item.added_by : doerOf(last)
}

const whoAddedSince = (item: Item, { list }: ShownList, before: AddedMeanwhile): Author | undefined => {
  if (idsOf(item).some((id) => before.left.has(id))) return undefined

  return idsOf(item).some((id) => before.known.has(id))
    ? whoCameBackWith(item, before)
    : adderOf(item.added_by, list.fed_by)
}

const lastSeqIn = ({ items, unsent }: ShownList): number =>
  Math.max(0, ...items.filter(({ id }) => !unsent.has(id)).map(({ seq }) => seq))

export const whoAdded = (here: Pick<Here, 'me' | 'say'>, by: Author): string =>
  isMe(here, by) && by.through !== null ? by.through : nameOf(here, by)

export const addedMeanwhile = (
  before: AddedMeanwhile | undefined,
  here: Pick<Here, 'me'>,
  shown: ShownList,
  began_at: string | undefined,
): AddedMeanwhile | undefined => {
  if (began_at === undefined) return undefined
  const { items } = shown
  const ids = items.flatMap(idsOf)
  const toGet = items.filter((item) => isLeft(item) && item.kept === null && !isPutOff(item, began_at))
  const left = new Set(toGet.flatMap(idsOf))
  const seq = lastSeqIn(shown)
  if (before?.began_at !== began_at) return { began_at, seq, known: new Set(ids), left, untold: [] }
  const untold = toGet.flatMap((item): Untold[] => {
    const told_of = before.untold.find(({ id }) => idsOf(item).includes(id))
    if (told_of !== undefined) return [{ id: item.id, by: told_of.by }]
    const by = whoAddedSince(item, shown, before)
    const isOwn = by === undefined || (isMe(here, by) && by.through === null)

    return isOwn ? [] : [{ id: item.id, by }]
  })

  return { began_at, seq: Math.max(before.seq, seq), known: new Set([...before.known, ...ids]), left, untold }
}
