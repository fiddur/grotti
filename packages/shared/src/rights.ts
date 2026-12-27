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
