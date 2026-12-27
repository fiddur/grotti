import { eq } from 'drizzle-orm'
import { expect, it } from 'vitest'

import { account, author, change } from '../db/schema.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { authorOf } from './authors.ts'
import { logChange } from './changes.ts'

it('is the same author each time, on the web and on the phone', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const phone = makeApp(deps, olle, { kind: 'phone', name: 'Pixel', rights: ['lists:write'] })
  const [web, again, on_phone] = [olle, olle, phone].map((one) => authorOf(deps.db, one.viewer()))

  expect(again).toEqual(web)
  expect(on_phone).toEqual(web)
  expect(web).toMatchObject({ kind: 'person', name: 'Olle', through: null })
})

it('says through which app', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const app = makeApp(deps, olle, { name: 'Byggvir', rights: ['lists:write'] })

  expect(authorOf(deps.db, app.viewer())).toMatchObject({ name: 'Olle', through: 'Byggvir' })
  expect(authorOf(deps.db, app.viewer()).id).toBe(authorOf(deps.db, app.viewer()).id)
  expect(authorOf(deps.db, app.viewer()).id).not.toBe(authorOf(deps.db, olle.viewer()).id)
})

it('takes the new name of a person, also for what they did before', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const { id } = authorOf(deps.db, olle.viewer())
  deps.db.update(account).set({ name: 'Olof' }).run()
  authorOf(deps.db, olle.viewer())

  expect(deps.db.select().from(author).where(eq(author.id, id)).get()?.name).toBe('Olof')
})

it('keeps the name on what a person did when their account is removed', () => {
  const deps = testDeps()
  const olle = makePerson(deps, 'Olle')
  const maja = makePerson(deps, 'Maja')
  for (const one of [olle, maja]) authorOf(deps.db, one.viewer())
  deps.db.delete(account).run()

  expect(
    deps.db
      .select()
      .from(author)
      .all()
      .map(({ name }) => name)
      .toSorted(),
  ).toEqual(['Maja', 'Olle'])
})

it('numbers changes, and never uses a number again', () => {
  const { db } = testDeps()
  const made = { at: '2026-12-27T12:00:00.000Z', made_at: '2026-12-27T12:00:00.000Z' }
  const log = () => logChange(db, { ...made, kind: 'list', object_id: 'a' })
  const [first, second] = [log(), log()]
  db.delete(change).run()

  expect(second).toBeGreaterThan(first ?? 0)
  expect(log()).toBeGreaterThan(second ?? 0)
})
