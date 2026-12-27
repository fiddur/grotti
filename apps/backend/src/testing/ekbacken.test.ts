import { expect, it } from 'vitest'

import { listsSeen } from '../services/access.ts'
import { seedEkbacken } from './ekbacken.ts'
import { testDeps } from './harness.ts'

it('gives each person their own lists', () => {
  const deps = testDeps()
  const { people } = seedEkbacken(deps)
  const names = Object.entries(people).map(([who, someone]) => [
    who,
    listsSeen(deps.db, someone.viewer())
      .map(({ list, seen_as }) => `${list.name} (${seen_as})`)
      .toSorted((one, other) => one.localeCompare(other, 'sv')),
  ])

  expect(Object.fromEntries(names)).toEqual({
    elin: [
      'Byggvaror (member)',
      'Båten i vår (member)',
      'Handla till stugan (member)',
      'Nyårsmiddag (member)',
      'Presenter (maker)',
      'Veckohandling (maker)',
    ],
    olle: ['Byggvaror (maker)', 'Nyårsmiddag (maker)', 'Veckohandling (member)'],
    maja: ['Byggvaror (member)', 'Nyårsmiddag (member)', 'Veckohandling (member)'],
    gun: [
      'Byggvaror (member)',
      'Båten i vår (member)',
      'Handla till stugan (maker)',
      'Nyårsmiddag (member)',
      'Veckohandling (member)',
    ],
    nils: ['Båten i vår (maker)', 'Handla till stugan (member)', 'Veckohandling (guest)'],
  })
})
