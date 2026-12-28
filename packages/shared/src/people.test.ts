import { expect, it } from 'vitest'

import { doerOf, isSamePerson } from './people.ts'

const nils = { id: '1', kind: 'person', account_id: 'nils' } as const
const nilsThroughAnApp = { id: '2', kind: 'person', account_id: 'nils' } as const
const frida = { id: '3', kind: 'outside_person', account_id: null } as const
const anders = { id: '4', kind: 'outside_person', account_id: null } as const
const gone = { id: '5', kind: 'person', account_id: null } as const
const alsoGone = { id: '6', kind: 'person', account_id: null } as const

it('knows a person again through another app', () => {
  expect(isSamePerson(nils, nilsThroughAnApp)).toBe(true)
  expect(isSamePerson(frida, frida)).toBe(true)
  expect(isSamePerson(gone, gone)).toBe(true)
})

it('does not mix up people without an account', () => {
  expect(isSamePerson(frida, anders)).toBe(false)
  expect(isSamePerson(gone, alsoGone)).toBe(false)
  expect(isSamePerson(frida, nils)).toBe(false)
  expect(isSamePerson({ ...frida, account_id: 'nils' }, nils)).toBe(false)
  expect(isSamePerson({ ...frida, account_id: 'nils' }, { ...anders, account_id: 'nils' })).toBe(false)
})

it('takes what an app does for its needs as done by the app, whoever connected it', () => {
  const by = { ...nils, name: 'Nils', through: 'Sage Burner' }
  const app = doerOf({ by, did: 'needs' })

  expect(app).toMatchObject({ kind: 'app', name: 'Sage Burner', account_id: null })
  expect(isSamePerson(app, by)).toBe(false)
  expect(doerOf({ by, did: 'ticked' })).toBe(by)
})
