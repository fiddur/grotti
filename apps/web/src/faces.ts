import type { Author, Person } from '@grotti/shared'

import type { Copy } from './copy/copy.ts'

export type Faces = ReadonlyMap<string, string | undefined>

export const facesIn = ({ known, households, lists }: Copy): Faces => {
  const me = known?.me ?? null
  const people = [
    ...(me === null ? [] : [me]),
    ...(known?.households ?? []).flatMap((one) => one.people),
    ...households.flatMap(({ members }) => members.map(({ person }) => person)),
    ...lists.flatMap(({ list }) => list.people),
  ]

  return new Map(people.map(({ id, picture }) => [id, picture]))
}

export const pictureOf = (faces: Faces, person: Person | Author): string | undefined => {
  if ('kind' in person) {
    return person.account_id === null ? undefined : faces.get(person.account_id)
  }

  return person.picture
}
