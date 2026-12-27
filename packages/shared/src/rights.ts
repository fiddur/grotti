export const rights = [
  'lists:read',
  'lists:add',
  'lists:write',
  'pantry:read',
  'pantry:write',
  'recipes:read',
  'households:write',
  'account:write',
  'server:write',
  'people:act',
] as const

export type Right = (typeof rights)[number]

export type Needs = 'nothing' | 'sign_in' | { all: readonly Right[] } | { one_of: readonly Right[] }

const includes: Partial<Record<Right, readonly Right[]>> = {
  'lists:write': ['lists:read', 'lists:add'],
  'pantry:write': ['pantry:read'],
}

export const hasRight = (given: readonly Right[], wanted: Right): boolean =>
  given.some((right) => right === wanted || includes[right]?.includes(wanted) === true)

export const meets = (needs: Needs, given: readonly Right[]): boolean => {
  if (typeof needs === 'string') return true

  return 'all' in needs
    ? needs.all.every((right) => hasRight(given, right))
    : needs.one_of.some((right) => hasRight(given, right))
}

export const usesLists = (given: readonly Right[]): boolean =>
  hasRight(given, 'lists:read') || hasRight(given, 'lists:add')

export const usesHouseholds = (given: readonly Right[]): boolean =>
  hasRight(given, 'pantry:read') || hasRight(given, 'households:write')

export const appRights: readonly Right[] = rights.filter((right) => right !== 'account:write')

export const everyRightIn = (given: readonly Right[]): Right[] =>
  rights.filter((right) => hasRight(given, right))

export const withRight = (given: readonly Right[], right: Right): Right[] => everyRightIn([...given, right])

export const withoutRight = (given: readonly Right[], right: Right): Right[] =>
  everyRightIn(given).filter((held) => !hasRight([held], right))
