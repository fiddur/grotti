import type { Author, Deed } from './types.ts'

export const pictureFrom = ['own', 'google', 'letter'] as const

type Known = Pick<Author, 'id' | 'kind' | 'account_id'>

export const isSamePerson = (one: Known, other: Known): boolean =>
  one.id === other.id ||
  (one.kind === 'person' &&
    other.kind === 'person' &&
    one.account_id !== null &&
    one.account_id === other.account_id)

const appOf = (name: string): Author => ({ id: name, name, kind: 'app', account_id: null, through: null })

export const doerOf = ({ by, did }: { by: Author; did: Deed }): Author =>
  did === 'needs' && by.through !== null ? appOf(by.through) : by

export const adderOf = (added_by: Author, fed_by: readonly { name: string }[]): Author =>
  added_by.kind === 'person' && fed_by.some(({ name }) => name === added_by.through)
    ? doerOf({ by: added_by, did: 'needs' })
    : added_by
