import type { ServerRole } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import {
  account,
  author,
  deviceLink,
  household,
  invite,
  list,
  member,
  passkey,
  session,
} from '../db/schema.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { readLink } from './links.ts'
import { saveSettings } from './settings.ts'
import { ownService } from './ways.ts'

const openServer = () => {
  const house = openHouse()
  const olle = makePerson(house.deps, 'Olle Ek', 'admin')

  return { ...house, olle }
}

type Server = ReturnType<typeof openServer>

const whoCan = async (ask: (server: Server, someone: Someone) => Promise<string>) => {
  const tryAs = (who: 'sten' | 'olle' | 'nils') => {
    const server = openServer()

    return ask(server, server[who])
  }

  return { superadmin: await tryAs('sten'), admin: await tryAs('olle'), user: await tryAs('nils') }
}

const forAdmins = { superadmin: 'yes', admin: 'yes', user: 'not_allowed' }

const forSuperadmins = { superadmin: 'yes', admin: 'not_allowed', user: 'not_allowed' }

describe('who may look after the people of the server', () => {
  it('is admins, for people who are not admins', async () => {
    expect(await whoCan(({ answerTo }, who) => answerTo(who, 'list_users', {}))).toEqual(forAdmins)
    for (const name of ['pause_user', 'resume_user', 'remove_user'] as const) {
      expect(await whoCan(({ answerTo, maja }, who) => answerTo(who, name, { account_id: maja.id }))).toEqual(
        forAdmins,
      )
      expect(
        await whoCan(({ deps, answerTo }, who) =>
          answerTo(who, name, { account_id: makePerson(deps, 'Eva', 'admin').id }),
        ),
      ).toEqual(forSuperadmins)
    }
  })

  it('is only superadmins for roles, settings and people who are locked out', async () => {
    const asks: ((server: Server, who: Someone) => Promise<string>)[] = [
      ({ answerTo, maja }, who) => answerTo(who, 'set_user_role', { account_id: maja.id, role: 'admin' }),
      ({ answerTo, maja }, who) => answerTo(who, 'make_sign_in_link', { account_id: maja.id }),
      ({ answerTo }, who) => answerTo(who, 'get_server_settings', {}),
      ({ answerTo }, who) => answerTo(who, 'update_server_settings', { name: 'Kvarnen' }),
    ]
    for (const ask of asks) expect(await whoCan(ask)).toEqual(forSuperadmins)
    expect(await whoCan(({ answerTo }, who) => answerTo(who, 'send_test_email', {}))).toEqual({
      ...forSuperadmins,
      superadmin: 'conflict',
    })
  })

  it('is nobody through another app, for what decides who gets in', async () => {
    const { deps, answerTo, sten, maja } = openServer()
    const app = makeApp(deps, sten, { rights: ['server:write'] })

    expect(await answerTo(app, 'list_users', {})).toBe('yes')
    expect(await answerTo(app, 'make_sign_in_link', { account_id: maja.id })).toBe('not_allowed')
    expect(await answerTo(app, 'set_user_role', { account_id: maja.id, role: 'admin' })).toBe('not_allowed')
    expect(await answerTo(app, 'update_server_settings', { name: 'Kvarnen' })).toBe('yes')
    for (const change of [
      { who_can_join: 'anyone' as const },
      { address: 'https://evil.example' },
      { oidc_address: 'https://evil.example' },
      { email_server: 'evil.example' },
      { run_by: 'Somebody else' },
      { contact_email: 'someone@evil.example' },
    ]) {
      expect(await answerTo(app, 'update_server_settings', change)).toBe('not_allowed')
    }
  })

  it('does not find someone who is not there', async () => {
    const { answerTo, sten } = openServer()
    for (const name of ['pause_user', 'remove_user', 'make_sign_in_link'] as const) {
      expect(await answerTo(sten, name, { account_id: 'nobody' })).toBe('not_found')
    }
  })
})

describe('the superadmins', () => {
  it('are never fewer than one', async () => {
    const { db, answerTo, ask, sten, olle } = openServer()
    const step_down = { account_id: sten.id, role: 'user' as ServerRole }
    expect(await answerTo(sten, 'set_user_role', step_down)).toBe('conflict')

    expect(await ask(sten, 'set_user_role', { account_id: olle.id, role: 'superadmin' })).toMatchObject({
      role: 'superadmin',
    })
    db.update(account).set({ paused_at: '2026-12-27T12:00:00Z' }).where(eq(account.id, olle.id)).run()
    expect(await answerTo(sten, 'set_user_role', step_down)).toBe('conflict')

    await ask(sten, 'resume_user', { account_id: olle.id })
    expect(await answerTo(sten, 'set_user_role', step_down)).toBe('yes')
    expect(await answerTo(sten, 'list_users', {})).toBe('not_allowed')
  })

  it('do not pause or remove themselves', async () => {
    const { answerTo, sten } = openServer()

    expect(await answerTo(sten, 'pause_user', { account_id: sten.id })).toBe('conflict')
    expect(await answerTo(sten, 'remove_user', { account_id: sten.id })).toBe('conflict')
  })
})

describe('someone who is no longer trusted', () => {
  it('leaves no sign-in link behind', async () => {
    for (const stop of ['pause_user', 'remove_user', 'set_user_role'] as const) {
      const { deps, db, ask, sten, maja } = openServer()
      const eva = makePerson(deps, 'Eva', 'superadmin')
      await ask(eva, 'make_sign_in_link', { account_id: maja.id })
      expect(db.select().from(deviceLink).all()).toHaveLength(1)

      if (stop === 'set_user_role') await ask(sten, stop, { account_id: eva.id, role: 'admin' })
      else await ask(sten, stop, { account_id: eva.id })
      expect(db.select().from(deviceLink).all()).toEqual([])
    }
  })

  it('cannot use a link that was made before the pause', async () => {
    const { db, ask, sten, maja } = openServer()
    const { url } = await ask(sten, 'make_sign_in_link', { account_id: maja.id })
    const token = url.slice(url.indexOf('#') + 1)
    expect(readLink(db, token, new Date())?.id).toBe(maja.id)
    db.update(account).set({ paused_at: '2026-12-27T12:00:00Z' }).where(eq(account.id, maja.id)).run()
    expect(readLink(db, token, new Date())).toBeUndefined()

    await ask(sten, 'pause_user', { account_id: maja.id })
    expect(db.select().from(deviceLink).all()).toHaveLength(1)
    await ask(sten, 'resume_user', { account_id: maja.id })
    await ask(sten, 'pause_user', { account_id: maja.id })
    expect(db.select().from(deviceLink).all()).toEqual([])
  })

  it('loses the right over the server in every app, also if they become admin again', async () => {
    const { deps, ask, answerTo, sten, olle } = openServer()
    const app = makeApp(deps, olle, { rights: ['server:write', 'lists:read'] })
    expect(await answerTo(app, 'list_users', {})).toBe('yes')
    await ask(sten, 'set_user_role', { account_id: olle.id, role: 'user' })
    await ask(sten, 'set_user_role', { account_id: olle.id, role: 'admin' })

    expect(await answerTo(app, 'list_users', {})).toBe('not_allowed')
    expect(await answerTo(olle, 'list_users', {})).toBe('yes')
  })

  it('has it back on their own phone when they become admin again', async () => {
    const { deps, ask, answerTo, sten, olle } = openServer()
    const phone = makeApp(deps, olle, { kind: 'phone', rights: ['server:write', 'account:write'] })
    await ask(sten, 'set_user_role', { account_id: olle.id, role: 'user' })
    expect(await answerTo(phone, 'list_users', {})).toBe('not_allowed')

    await ask(sten, 'set_user_role', { account_id: olle.id, role: 'admin' })
    expect(await answerTo(phone, 'list_users', {})).toBe('yes')
  })
})

describe('the list of people', () => {
  it('says how they sign in and which households they are in', async () => {
    const { deps, db, ask, sten, elin } = openServer()
    makeHousehold(deps, { name: 'Stugan', runs: [elin] })
    saveSettings(db, { oidc_on: true, oidc_name: 'Ekens id', oidc_address: 'https://id.example.org' })
    const at = '2026-12-27T12:00:00.000Z'
    const linked = { account_id: elin.id, created_at: at }
    db.$client
      .prepare('insert into identity (provider, subject, account_id, created_at) values (?, ?, ?, ?)')
      .run(ownService('https://id.example.org/'), 'elin', linked.account_id, linked.created_at)
    db.insert(passkey)
      .values({
        id: 'old',
        credential_id: 'old',
        public_key: '',
        name: 'Old',
        rp_id: 'old.example.org',
        ...linked,
      })
      .run()
    const { users } = await ask(sten, 'list_users', {})

    expect(users.map(({ name }) => name)).toEqual(['Elin Ek', 'Maja Ek', 'Nils Berg', 'Olle Ek', 'Sten'])
    expect(users[0]).toMatchObject({
      role: 'user',
      paused: false,
      signs_in_with: ['Ekens id'],
      households: ['Ekbacken', 'Stugan'],
    })
  })
})

describe('a paused person', () => {
  it('is signed out everywhere, and can come back to everything', async () => {
    const { deps, db, ask, olle, elin, household_id } = openServer()
    const app = makeApp(deps, elin, { rights: ['households:write'], households: 'every' })
    expect(await ask(olle, 'pause_user', { account_id: elin.id })).toMatchObject({ paused: true })
    expect(() => elin.viewer()).toThrow('Nobody is signed in')
    expect(() => app.viewer()).toThrow('Nobody is signed in')

    expect(await ask(olle, 'resume_user', { account_id: elin.id })).toMatchObject({ paused: false })
    expect(db.select().from(session).where(eq(session.account_id, elin.id)).all()).toEqual([])
    expect((await ask(app, 'get_household', { household_id })).role).toBe('runs')
  })
})

describe('removing a person', () => {
  it('keeps what others use, and passes on what the person ran', async () => {
    const { deps, db, ask, sten, elin, maja, nils, household_id, list_id, changesDuring } = openServer()
    const alone = makeHousehold(deps, { name: 'Elins vrå', runs: [elin] })
    const own = makeList(deps, { name: 'Presenter', maker: elin })
    const shared = makeList(deps, { name: 'Båten', maker: elin, guests: [nils] })
    await ask(elin, 'update_household', { household_id, name: 'Eken' })

    const changes = await changesDuring(() => ask(sten, 'remove_user', { account_id: elin.id }))
    expect(changes).toContainEqual({ kind: 'household', object_id: household_id, account_id: null })
    expect(changes).toContainEqual({ kind: 'list', object_id: shared, account_id: null })
    expect(db.select().from(household).where(eq(household.id, alone)).all()).toEqual([])
    expect(db.select().from(list).where(eq(list.id, own)).all()).toEqual([])
    expect(db.select().from(list).where(eq(list.id, shared)).get()?.made_by).toBeNull()
    expect(db.select().from(list).where(eq(list.id, list_id)).get()?.made_by).toBeNull()
    expect(db.select().from(member).where(eq(member.household_id, household_id)).all()).toMatchObject([
      { account_id: maja.id, role: 'runs' },
    ])
    expect(db.select().from(author).where(eq(author.name, 'Elin Ek')).all()).toMatchObject([
      { account_id: null },
    ])
  })
})

it('forgets the email address that somebody who is removed was invited with', async () => {
  const { db, ask, sten, elin, nils, list_id } = openServer()
  await ask(elin, 'create_invite', { to: 'list', list_id, email: 'nils@example.org' })
  await ask(elin, 'create_invite', { to: 'list', list_id, email: 'ida@example.org' })
  db.update(invite).set({ used_by: nils.id }).where(eq(invite.email, 'nils@example.org')).run()

  await ask(sten, 'remove_user', { account_id: nils.id })
  expect(db.select().from(invite).all()).toMatchObject([{ email: 'ida@example.org' }])
})

describe('the ways to sign in', () => {
  const at = '2026-12-27T12:00:00.000Z'

  const withWays = () => {
    const server = openServer()
    const { db, elin } = server
    const addPasskey = (id: string, rp_id: string) =>
      db
        .insert(passkey)
        .values({
          id,
          account_id: elin.id,
          credential_id: id,
          public_key: '',
          rp_id,
          name: id,
          created_at: at,
        })
        .run()

    return { ...server, addPasskey }
  }

  it('say which ones work, and the last one that does cannot be removed', async () => {
    const { ask, answerTo, elin, addPasskey } = withWays()
    addPasskey('laptop', 'grotti.example.org')
    addPasskey('old', 'old.example.org')
    const works = async () =>
      (await ask(elin, 'list_sign_ins', {})).sign_ins.map((one) => [one.name, one.works])
    expect(await works()).toEqual([
      ['laptop', true],
      ['old', false],
    ])

    expect(await answerTo(elin, 'remove_sign_in', { sign_in_id: 'laptop' })).toBe('conflict')
    await ask(elin, 'remove_sign_in', { sign_in_id: 'old' })
    expect(await answerTo(elin, 'remove_sign_in', { sign_in_id: 'laptop' })).toBe('conflict')
    addPasskey('phone', 'grotti.example.org')
    const left = await ask(elin, 'remove_sign_in', { sign_in_id: 'laptop' })
    expect(left.sign_ins).toMatchObject([{ name: 'phone' }])
    expect(await works()).toEqual([['phone', true]])
  })

  it('can be removed when none of them work', async () => {
    const { answerTo, elin, addPasskey } = withWays()
    addPasskey('old', 'old.example.org')

    expect(await answerTo(elin, 'remove_sign_in', { sign_in_id: 'old' })).toBe('yes')
  })

  it('belong to the person', async () => {
    const { answerTo, maja, addPasskey } = withWays()
    addPasskey('laptop', 'grotti.example.org')
    addPasskey('phone', 'grotti.example.org')

    expect(await answerTo(maja, 'remove_sign_in', { sign_in_id: 'laptop' })).toBe('not_found')
  })
})

describe('notices', () => {
  it('are shown until the person has seen them', async () => {
    const { deps, ask, answerTo, sten, elin, maja, changesDuring } = openServer()
    const make = () => ask(sten, 'make_sign_in_link', { account_id: elin.id })
    const [told] = await changesDuring(make)
    expect(told).toMatchObject({ kind: 'notice', account_id: elin.id })
    await ask(sten, 'make_sign_in_link', { account_id: sten.id })
    expect((await ask(sten, 'list_notices', {})).notices).toEqual([])

    const app = makeApp(deps, elin, { rights: ['lists:write'], lists: 'every' })
    expect((await ask(app, 'list_notices', {})).notices).toEqual([])
    const notice_id = (await ask(elin, 'list_notices', {})).notices[0]?.id ?? ''
    expect(await answerTo(maja, 'dismiss_notice', { notice_id })).toBe('not_found')
    expect(await answerTo(app, 'dismiss_notice', { notice_id })).toBe('not_found')
    await ask(elin, 'dismiss_notice', { notice_id })
    expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
  })
})
