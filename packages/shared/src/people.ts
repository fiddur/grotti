import type { Author, Deed } from './types.ts'

type Known = Pick<Author, 'id' | 'kind' | 'account_id'>

export const isSamePerson = (one: Known, other: Known): boolean =>
  one.id === other.id ||
  (one.kind === 'person' &&
    other.kind === 'person' &&
    one.account_id !== null &&
    one.account_id === other.account_id)

export const doerOf = ({ by, did }: { by: Author; did: Deed }): Author =>
  did === 'needs' && by.through !== null
    ? { id: by.through, name: by.through, kind: 'app', account_id: null, through: null }
    : by
