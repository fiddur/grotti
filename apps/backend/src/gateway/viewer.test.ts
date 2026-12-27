import { expect, it } from 'vitest'

import { account } from '../db/schema.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { viewerByAccessToken, viewerBySession } from './viewer.ts'

const later = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000)

it('knows a person by their session until it ends', () => {
  const deps = testDeps()
  const { id, token } = makePerson(deps, 'Olle')

  expect(viewerBySession(deps.db, token, later(89))?.account.id).toBe(id)
  expect(viewerBySession(deps.db, token, later(91))).toBeNull()
  expect(viewerBySession(deps.db, 'made-up', later(0))).toBeNull()
})

it('knows an app by its access token until it ends', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const { token } = makeApp(deps, olle, { rights: [], access_expires_at: later(1).toISOString() })

  expect(viewerByAccessToken(deps.db, token, later(0))?.account.id).toBe(olle.id)
  expect(viewerByAccessToken(deps.db, token, later(2))).toBeNull()
})

it('does not take one kind of token for the other', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const app = makeApp(deps, olle, { rights: [] })

  expect(viewerByAccessToken(deps.db, olle.token, later(0))).toBeNull()
  expect(viewerBySession(deps.db, app.token, later(0))).toBeNull()
})

it('lets nobody in while the account is paused', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const app = makeApp(deps, olle, { rights: [] })
  deps.db
    .update(account)
    .set({ paused_at: later(0).toISOString() })
    .run()

  expect(viewerBySession(deps.db, olle.token, later(0))).toBeNull()
  expect(viewerByAccessToken(deps.db, app.token, later(0))).toBeNull()
})

it('gives the right to the server only to admins, also through an app', () => {
  const deps = testDeps()
  const rights = (['user', 'admin', 'superadmin'] as const).map((role) => {
    const person = makePerson(deps, role, role)
    const app = makeApp(deps, person, { rights: ['server:write'] })

    return [role, ...[person, app].map((one) => one.viewer().rights.includes('server:write'))]
  })

  expect(rights).toEqual([
    ['user', false, false],
    ['admin', true, true],
    ['superadmin', true, true],
  ])
})

it('gives the right to the account only to Grotti’s own apps', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const kinds = (['phone', 'app', 'assistant', 'key'] as const).filter((kind) =>
    makeApp(deps, olle, { kind, rights: ['account:write'] })
      .viewer()
      .rights.includes('account:write'),
  )

  expect(olle.viewer().rights).toContain('account:write')
  expect(olle.viewer().rights).not.toContain('people:act')
  expect(kinds).toEqual(['phone'])
})
