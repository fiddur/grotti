import type { ShownList } from '../copy/shown.ts'

export interface ListGroups {
  of_household: ShownList[]
  only_mine: ShownList[]
  shared: ShownList[]
}

export const listGroups = (lists: readonly ShownList[], household_id: string | undefined): ListGroups => {
  const sorted = lists.toSorted((one, other) => one.list.name.localeCompare(other.list.name))

  return {
    of_household: sorted.filter(
      ({ list }) => list.household_id !== null && list.household_id === household_id,
    ),
    only_mine: sorted.filter(({ list }) => list.household_id === null && list.seen_as !== 'guest'),
    shared: sorted.filter(({ list }) => list.seen_as === 'guest'),
  }
}
