import type { Right } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { account, connection, listGuest, list as listTable } from '../db/schema.ts'
import { noteUse } from '../gateway/viewer.ts'
import { refusalIn } from '../refusal.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { forgetLostLists, listsSeen } from './access.ts'
import { appOptions, connectedApps, createApiKey, disconnectApp, updateConnectedApp } from './apps.ts'
import { saveSettings, settingsOf } from './settings.ts'

const doing = { by: null, at: '2026-12-27T12:00:00Z' }

const errorOf = (run: () => unknown): string => {
  try {
    run()

    return 'none'
  } catch (failure) {
    return refusalIn(failure)?.error ?? String(failure)
  }
}

const ekbacken = () => {
  const deps = testDeps()
  const [runs, member, guest, stranger] = [
    makePerson(deps, 'Elin Ek'),
    makePerson(deps, 'Olle Ek'),
    makePerson(deps, 'Gun Lindh'),
    makePerson(deps, 'Nils Berg'),
  ]
  const household_id = makeHousehold(deps, { runs: [runs], members: [member] })
  const list_id = makeList(deps, { maker: runs, household_id, guests: [guest] })

  return { deps, db: deps.db, now: deps.now(), runs, member, guest, stranger, household_id, list_id }
}

describe('what a person can give to an app', () => {
  it('is what they see themselves', () => {
    const { db, runs, member, guest, stranger, household_id, list_id } = ekbacken()
    const seenBy = (person: Someone) => {
      const { lists, households } = appOptions(db, person.viewer())

      return [lists.map(({ id }) => id), households.map(({ id }) => id)]
    }

    expect(seenBy(runs)).toEqual([[list_id], [household_id]])
    expect(seenBy(member)).toEqual([[list_id], [household_id]])
    expect(seenBy(guest)).toEqual([[list_id], []])
    expect(seenBy(stranger)).toEqual([[], []])
    expect(appOptions(db, guest.viewer()).lists[0]?.household_name).toBeNull()
  })

  it('comes with the address of the server, as assistants need it', () => {
    const { db, runs } = ekbacken()
    expect(appOptions(db, runs.viewer()).address).toBeNull()
    saveSettings(db, { address: 'https://grotti.example.org/' })

    expect(appOptions(db, runs.viewer()).address).toBe('https://grotti.example.org')
  })

  it('is refused as if it were not there when they do not see it', () => {
    const { db, now, runs, member, guest, stranger, household_id, list_id } = ekbacken()
    const make = (person: Someone, reach: { list_ids?: string[]; household_ids?: string[] }) =>
      errorOf(() =>
        createApiKey(db, person.viewer(), { name: 'Skärm', rights: ['lists:read'], ...reach }, now),
      )

    expect([runs, member, guest, stranger].map((person) => make(person, { list_ids: [list_id] }))).toEqual([
      'none',
      'none',
      'none',
      'not_found',
    ])
    expect(
      [runs, member, guest, stranger].map((person) => make(person, { household_ids: [household_id] })),
    ).toEqual(['none', 'none', 'not_found', 'not_found'])
  })

  it('includes the server only for an admin, and their own account for nobody', () => {
    const { deps, db, now, runs } = ekbacken()
    const admin = makePerson(deps, 'Maja Ek', 'admin')
    const make = (person: Someone, right: Right) =>
      errorOf(() => createApiKey(db, person.viewer(), { name: 'Skript', rights: [right] }, now))

    expect(make(runs, 'server:write')).toBe('not_allowed')
    expect(make(admin, 'server:write')).toBe('none')
    expect(make(admin, 'account:write')).toBe('not_allowed')
    expect(appOptions(db, runs.viewer()).rights).not.toContain('server:write')
    expect(appOptions(db, admin.viewer()).rights).not.toContain('account:write')
  })

  it('stops being the server when they are no longer an admin', () => {
    const { deps, db } = ekbacken()
    const admin = makePerson(deps, 'Maja Ek', 'admin')
    const key = makeApp(deps, admin, { kind: 'key', rights: ['lists:read', 'server:write'] })
    expect(key.viewer().rights).toContain('server:write')
    db.update(account).set({ role: 'user' }).where(eq(account.id, admin.id)).run()

    expect(key.viewer().rights).toEqual(['lists:read'])
    expect(connectedApps(db, admin.viewer())[0]?.rights).toEqual(['lists:read'])
    updateConnectedApp(db, admin.viewer(), { app_id: key.id, every_list: true }, doing)
    db.update(account).set({ role: 'admin' }).where(eq(account.id, admin.id)).run()
    expect(key.viewer().rights).toEqual(['lists:read'])
  })
})

describe('lists and households', () => {
  it('are not saved without a right that uses them, since nobody would see that they are', () => {
    const { db, now, runs, household_id, list_id } = ekbacken()
    const make = (...rights: Right[]) => {
      const reach = { rights, list_ids: [list_id], household_ids: [household_id] }
      const { app } = createApiKey(db, runs.viewer(), { name: 'Skript', ...reach }, now)

      return [app.lists.length, app.households.length]
    }
    const all = createApiKey(
      db,
      runs.viewer(),
      { name: 'Allt', rights: ['recipes:read'], every_list: true, every_household: true },
      now,
    )

    expect(make('lists:read')).toEqual([1, 0])
    expect(make('lists:add')).toEqual([1, 0])
    expect(make('pantry:read')).toEqual([0, 1])
    expect(make('households:write')).toEqual([0, 1])
    expect(make('recipes:read')).toEqual([0, 0])
    expect(all.app).toMatchObject({ every_list: false, every_household: false })
  })
})

describe('API keys', () => {
  it('can be limited to one list and to reading', () => {
    const { db, deps, now, runs, list_id } = ekbacken()
    makeList(deps, { name: 'Byggvaror', maker: runs })
    const { app, key } = createApiKey(
      db,
      runs.viewer(),
      { name: 'Skärmen i köket', rights: ['lists:read'], list_ids: [list_id] },
      now,
    )

    expect(key).toMatch(/^grotti_key_[\w-]{43}$/)
    expect(app).toMatchObject({
      kind: 'key',
      name: 'Skärmen i köket',
      rights: ['lists:read'],
      every_list: false,
      lists: [{ id: list_id, name: 'Veckohandling' }],
      households: [],
    })
    expect(JSON.stringify(db.select().from(connection).all())).not.toContain(key)
  })

  it('may do nothing until they are given something', () => {
    const { db, now, runs } = ekbacken()

    expect(createApiKey(db, runs.viewer(), { name: 'Tom' }, now).app).toMatchObject({
      rights: [],
      every_list: false,
      every_household: false,
      lists: [],
      households: [],
    })
  })

  it('cannot be made when they are switched off, but those there are go on', () => {
    const { db, deps, now, runs } = ekbacken()
    const key = makeApp(deps, runs, { kind: 'key', rights: ['lists:read'] })
    saveSettings(db, { ...settingsOf(db), keys_on: false })

    expect(errorOf(() => createApiKey(db, runs.viewer(), { name: 'Ny' }, now))).toBe('not_allowed')
    expect(key.viewer().rights).toEqual(['lists:read'])
  })
})

describe('changing what an app may do', () => {
  it('leaves what is not said as it was', () => {
    const { db, deps, runs, household_id, list_id } = ekbacken()
    const other = makeList(deps, { name: 'Byggvaror', maker: runs })
    const app = makeApp(deps, runs, {
      rights: ['lists:write'],
      lists: [list_id],
      households: [household_id],
    })
    const change = (input: Omit<Parameters<typeof updateConnectedApp>[2], 'app_id'>) =>
      updateConnectedApp(db, runs.viewer(), { app_id: app.id, ...input }, doing)

    expect(change({ rights: ['lists:read'] })).toMatchObject({
      rights: ['lists:read'],
      lists: [{ id: list_id }],
      households: [],
    })
    expect(change({ list_ids: [other] }).lists).toEqual([{ id: other, name: 'Byggvaror' }])
    expect(change({ every_list: true })).toMatchObject({ every_list: true, lists: [] })
    expect(change({ rights: ['lists:add'] }).every_list).toBe(true)
    expect(change({ list_ids: [list_id] })).toMatchObject({ every_list: false, lists: [{ id: list_id }] })
    expect(change({ rights: ['lists:read', 'pantry:read'], every_household: true }).every_household).toBe(
      true,
    )
    expect(errorOf(() => change({ every_list: true, list_ids: [other] }))).toBe('bad_request')
    expect(listsSeen(db, app.viewer()).map(({ list }) => list.id)).toEqual([list_id])
  })

  it('is only for the one who let it in', () => {
    const { db, deps, runs, member } = ekbacken()
    const app = makeApp(deps, runs, { rights: ['lists:read'] })
    const input = { app_id: app.id, rights: ['lists:write' as const] }

    expect(errorOf(() => updateConnectedApp(db, member.viewer(), input, doing))).toBe('not_found')
    expect(errorOf(() => disconnectApp(db, member.viewer(), app.id, doing))).toBe('not_found')
    expect(connectedApps(db, member.viewer())).toEqual([])
    expect(app.viewer().rights).toEqual(['lists:read'])
  })

  it('is not for Grotti’s own app, which can only be signed out', () => {
    const { db, deps, runs } = ekbacken()
    const phone = makeApp(deps, runs, { kind: 'phone', rights: ['account:write'], lists: 'every' })

    expect(
      errorOf(() => updateConnectedApp(db, runs.viewer(), { app_id: phone.id, rights: [] }, doing)),
    ).toBe('not_allowed')
    disconnectApp(db, runs.viewer(), phone.id, doing)
    expect(() => phone.viewer()).toThrow('Nobody is signed in')
  })

  it('keeps a deleted list for when it is brought back', () => {
    const { db, deps, runs, list_id } = ekbacken()
    const app = makeApp(deps, runs, { rights: ['lists:read'], lists: [list_id] })
    db.update(listTable).set({ deleted_at: '2026-12-27' }).run()
    updateConnectedApp(db, runs.viewer(), { app_id: app.id, rights: ['lists:write'] }, doing)
    db.update(listTable).set({ deleted_at: null }).run()

    expect(listsSeen(db, app.viewer())).toHaveLength(1)
  })

  it('does not give back a list that was lost and found again', () => {
    const { db, deps, guest, list_id } = ekbacken()
    const app = makeApp(deps, guest, { rights: ['lists:read'], lists: [list_id] })
    db.delete(listGuest).run()
    forgetLostLists(db)

    expect(connectedApps(db, guest.viewer())[0]?.lists).toEqual([])
    updateConnectedApp(db, guest.viewer(), { app_id: app.id, rights: ['lists:write'] }, doing)
    db.insert(listGuest).values({ list_id, account_id: guest.id, joined_at: '2026-12-27' }).run()
    expect(listsSeen(db, app.viewer())).toEqual([])
  })
})

describe('when an app was used', () => {
  it('is noted now and then, and each new version at once', () => {
    const { db, deps, runs } = ekbacken()
    const phone = makeApp(deps, runs, { kind: 'phone', rights: ['lists:read'] })
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 27, 12, minute))
    const seen = () => {
      const [found] = connectedApps(db, runs.viewer())

      return [found?.last_used_at, found?.app_version]
    }

    expect(seen()).toEqual([null, null])
    noteUse(db, phone.id, at(0), '0.3.0')
    expect(seen()).toEqual([at(0).toISOString(), '0.3.0'])
    noteUse(db, phone.id, at(4), null)
    expect(seen()).toEqual([at(0).toISOString(), '0.3.0'])
    noteUse(db, phone.id, at(4), '0.3.1')
    expect(seen()).toEqual([at(4).toISOString(), '0.3.1'])
    noteUse(db, phone.id, at(9), null)
    expect(seen()).toEqual([at(9).toISOString(), '0.3.1'])
  })
})
