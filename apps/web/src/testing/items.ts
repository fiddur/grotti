import type { Item, ListSummary } from '@grotti/shared'

import { mergeItem } from '@grotti/shared'

import { authorOf } from '../copy/shown.ts'

export const olle = authorOf({ id: 'olle', name: 'Olle' })

export const list: ListSummary = {
  id: 'list',
  seq: 1,
  name: 'Veckohandling',
  sort: 'added',
  household_id: null,
  seen_as: 'maker',
  can_manage: true,
  made_by: null,
  left: 0,
  ticked: 0,
  people: [],
  guests: [],
  fed_by: [],
  here: [],
  ticking: null,
  latest: null,
  ica_name: null,
  deleted_at: null,
}

export const itemNamed = (name: string): Item => {
  const item = mergeItem(
    [],
    { seq: 1, seen: 0, by: olle, at: '2026-12-28T12:01:00.000Z' },
    {
      list_id: 'list',
      deed: {
        did: 'added',
        id: name,
        name,
        thing_id: null,
        section_id: null,
        part: { id: `${name}-part`, kind: 'added', amount: null, unit: null, label: null, url: null },
      },
    },
  )
  if (item === null) throw new Error(`${name} was not made`)

  return item
}
