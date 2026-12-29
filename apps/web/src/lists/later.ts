import type { Item, ListSummary, Tick } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'

import { isTicked } from '../copy/shown.ts'

export const lastPutOff = ({ next_time = [] }: Item): Tick | undefined =>
  next_time.toSorted((one, other) => one.at.localeCompare(other.at)).at(-1)

const isAfter = (item: Item, since: string | undefined): boolean => {
  const last = lastPutOff(item)

  return last !== undefined && (since === undefined || last.at > since)
}

export const isPutOff = (item: Item, began_at: string): boolean => !isTicked(item) && isAfter(item, began_at)

export const isForNextTime = (item: Item, { shopped_at }: ListSummary): boolean =>
  !isTicked(item) && isAfter(item, shopped_at)

export const countedWhile = (
  { items }: Pick<ShownList, 'items'>,
  began_at: string,
): Pick<ListSummary, 'left' | 'ticked'> => ({
  left: items.filter((item) => !isTicked(item) && !item.enough && !isPutOff(item, began_at)).length,
  ticked: items.filter(isTicked).length,
})
