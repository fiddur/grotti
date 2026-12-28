import type { PasskeyDoor } from '@grotti/shared'

import { count, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Deps } from '../deps.ts'

import { buildApp } from '../app.ts'
import { account, passkey, session } from '../db/schema.ts'
import { SESSION_COOKIE } from '../gateway/request.ts'
import { newSetupCode } from '../services/recovery.ts'
import { saveSettings, settingsOf } from '../services/settings.ts'
import { setupCode } from '../services/setup.ts'
import { createAuthenticator } from '../testing/authenticator.ts'
import { openBrowser } from '../testing/browser.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makePerson } from '../testing/people.ts'

const HOME = 'http://localhost:3000'

const setupDoor = ({ db }: Deps) => ({
  for: 'setup' as const,
  code: setupCode(db),
  name: 'Elin Ek',
  address: HOME,
  lang: 'sv' as const,
})

const accountsIn = ({ db }: Deps) => db.select({ accounts: count() }).from(account).get()?.accounts

const started = async (overrides: Partial<Deps> = {}) => {
  const deps = testDeps({}, overrides)
  const app = buildApp(deps)
  const elin = openBrowser(app)
  const { authenticator } = await elin.register(setupDoor(deps))
  const { body: me } = await elin.ask('GET', '/api/me')

  return { deps, app, elin, authenticator, me }
}

const clock = () => {
  const held = { now: new Date('2026-12-27T12:00:00Z') }

  return {
    now: () => held.now,
    pass: (minutes: number) => {
      held.now = new Date(held.now.getTime() + minutes * 60_000)
    },
  }
}

describe('what anyone can read about the server', () => {
  it('is who runs it and where to ask, once they have written it', async () => {
    const deps = testDeps()
    const stranger = openBrowser(buildApp(deps))
    const read = async () => (await stranger.ask('GET', '/api/auth/state')).body
    expect(await read()).toMatchObject({ signed_in: false, run_by: '', contact_email: '' })
    saveSettings(deps.db, { run_by: 'Sten Ek', contact_email: 'sten@example.org' })

    expect(await read()).toMatchObject({ run_by: 'Sten Ek', contact_email: 'sten@example.org' })
  })

  it('is its default language', async () => {
    const deps = testDeps()
    const stranger = openBrowser(buildApp(deps))
    const read = async () => (await stranger.ask('GET', '/api/auth/state')).body
    expect(await read()).toMatchObject({ default_lang: 'auto' })
    saveSettings(deps.db, { default_lang: 'sv' })

    expect(await read()).toMatchObject({ default_lang: 'sv' })
  })
})

describe('the first start', () => {
  it('makes the first account a superadmin, once', async () => {
    const deps = testDeps()
    const browser = openBrowser(buildApp(deps))
    const door = setupDoor(deps)
    expect((await browser.ask('GET', '/api/auth/state')).body).toMatchObject({
      needs_setup: true,
      signed_in: false,
      address: null,
      android_app_id: 'io.github.fiddur.grotti',
    })

    const { status, authenticator } = await browser.register(door)
    expect(status).toBe(200)
    expect((await browser.ask('GET', '/api/me')).body).toMatchObject({
      name: 'Elin Ek',
      role: 'superadmin',
      lang: 'sv',
    })
    expect(settingsOf(deps.db).address).toBe(HOME)
    expect((await browser.ask('GET', '/api/auth/state')).body).toMatchObject({
      needs_setup: false,
      signed_in: true,
    })

    const another = openBrowser(buildApp(deps))
    expect((await another.register(door)).status).toBe(409)
    expect((await another.signIn(authenticator)).status).toBe(200)
    expect(accountsIn(deps)).toBe(1)
  })

  it('makes one account when two people finish at the same time', async () => {
    const deps = testDeps()
    const app = buildApp(deps)
    const door = setupDoor(deps)
    const ready = await Promise.all(
      [openBrowser(app), openBrowser(app)].map(async (browser) => {
        const { body } = await browser.post('/api/auth/passkey/register/options', door)

        return { browser, response: createAuthenticator(HOME).register(body) }
      }),
    )
    const answers = await Promise.all(
      ready.map(({ browser, response }) => browser.post('/api/auth/passkey/register', { door, response })),
    )

    expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200, 409]))
    expect(accountsIn(deps)).toBe(1)
  })

  it('takes the code as people type it', async () => {
    const deps = testDeps()
    const code = setupCode(deps.db).toLowerCase().replace('-', ' ')

    expect((await openBrowser(buildApp(deps)).register({ ...setupDoor(deps), code })).status).toBe(200)
  })

  it('needs the right code, and stops someone who guesses', async () => {
    const { now, pass } = clock()
    const deps = testDeps({}, { now })
    const browser = openBrowser(buildApp(deps))
    const wrong = { ...setupDoor(deps), code: 'AAAA-AAAA' }
    for (const _ of Array.from({ length: 10 })) expect((await browser.register(wrong)).status).toBe(403)

    expect((await browser.register(setupDoor(deps))).status).toBe(429)
    pass(16)
    expect((await browser.register(setupDoor(deps))).status).toBe(200)
  })

  it('needs an address without a path, and a passkey made on it', async () => {
    const deps = testDeps()
    const browser = openBrowser(buildApp(deps))
    const at = (address: string) => browser.register({ ...setupDoor(deps), address })

    expect((await at('http://localhost:3000/grotti')).status).toBe(400)
    expect((await at('ftp://localhost')).status).toBe(400)
    expect((await at('https://grotti.example.org')).status).toBe(400)
    expect(accountsIn(deps)).toBe(0)
    expect(settingsOf(deps.db).address).toBeNull()
  })

  it('is not possible to make another account before it', async () => {
    const deps = testDeps()
    saveSettings(deps.db, { who_can_join: 'anyone', address: HOME })
    const { status } = await openBrowser(buildApp(deps)).register({ for: 'sign_up', name: 'Eve', lang: 'en' })

    expect([status, accountsIn(deps)]).toEqual([409, 0])
  })
})

describe('a new account', () => {
  it('needs an invitation, unless anyone can join', async () => {
    const { deps, app } = await started()
    const door: PasskeyDoor = { for: 'sign_up', name: 'Nils Berg', lang: 'sv', own_lang: 'en' }
    expect((await openBrowser(app).register(door)).status).toBe(403)

    saveSettings(deps.db, { who_can_join: 'anyone' })
    const nils = openBrowser(app)
    expect((await nils.register(door)).status).toBe(200)
    expect((await nils.ask('GET', '/api/me')).body).toMatchObject({
      role: 'user',
      lang: 'en',
      lang_from: 'person',
    })
  })

  it('joins with an invitation, which then stops working', async () => {
    const { deps, app, elin } = await started()
    const house = await elin.post('/api/households', { name: 'Ekbacken' })
    const { body } = await elin.post('/api/invites', { to: 'household', household_id: house.body.id })
    const door: PasskeyDoor = { for: 'join', token: body.token, name: 'Olle Ek', lang: 'sv' }

    const olle = openBrowser(app)
    expect((await olle.register(door)).body).toEqual({ household_id: house.body.id, list_id: null })
    expect((await olle.ask('GET', '/api/households')).body.households).toMatchObject([
      { name: 'Ekbacken', role: 'member', people: [{ name: 'Elin Ek' }, { name: 'Olle Ek' }] },
    ])

    expect((await openBrowser(app).register(door)).status).toBe(404)
    expect(accountsIn(deps)).toBe(2)
  })

  it('lets several new people in with an invitation for many, until someone is removed', async () => {
    const { deps, app, elin } = await started()
    const { body: house } = await elin.post('/api/households', { name: 'Ekbacken' })
    const { body } = await elin.post('/api/invites', {
      to: 'household',
      household_id: house.id,
      for_many: true,
    })
    const doorFor = (name: string): PasskeyDoor => ({ for: 'join', token: body.token, name, lang: 'sv' })
    const [olle, maja] = [openBrowser(app), openBrowser(app)]
    expect((await olle.register(doorFor('Olle Ek'))).status).toBe(200)
    expect((await maja.register(doorFor('Maja Ek'))).status).toBe(200)
    const { id } = (await olle.ask('GET', '/api/me')).body

    const slow = openBrowser(app)
    const authenticator = createAuthenticator(HOME)
    const options = await slow.post('/api/auth/passkey/register/options', doorFor('Olle igen'))
    expect((await elin.ask('DELETE', `/api/households/${house.id}/members/${id}`)).status).toBe(200)
    const response = authenticator.register(options.body)
    const late = await slow.post('/api/auth/passkey/register', { door: doorFor('Olle igen'), response })
    expect(late.status).toBe(404)
    expect(accountsIn(deps)).toBe(3)
  })

  it('is not made when the invitation is used up while the passkey is made', async () => {
    const { deps, app, elin } = await started()
    const { body } = await elin.post('/api/invites', { to: 'server' })
    const door: PasskeyDoor = { for: 'join', token: body.token, name: 'Olle Ek', lang: 'sv' }
    const slow = openBrowser(app)
    const authenticator = createAuthenticator(HOME)
    const options = await slow.post('/api/auth/passkey/register/options', door)
    expect((await openBrowser(app).register(door)).status).toBe(200)

    const response = authenticator.register(options.body)
    expect((await slow.post('/api/auth/passkey/register', { door, response })).status).toBe(404)
    expect(slow.cookies.has(SESSION_COOKIE)).toBe(false)
    expect(accountsIn(deps)).toBe(2)
  })

  it('cannot use an invitation when nobody new can join', async () => {
    const { deps, app, elin } = await started()
    const { body } = await elin.post('/api/invites', { to: 'server' })
    saveSettings(deps.db, { who_can_join: 'nobody' })
    const door: PasskeyDoor = { for: 'join', token: body.token, name: 'Olle Ek', lang: 'sv' }

    expect((await openBrowser(app).register(door)).status).toBe(403)
  })
})

describe('a passkey', () => {
  it('answers a question once, and only for ten minutes', async () => {
    const { now, pass } = clock()
    const { app, authenticator } = await started({ now })
    const browser = openBrowser(app)
    const { body } = await browser.post('/api/auth/passkey/sign-in/options')
    const response = authenticator.signIn(body)
    expect((await browser.post('/api/auth/passkey/sign-in', { response })).status).toBe(200)
    expect((await browser.post('/api/auth/passkey/sign-in', { response })).status).toBe(400)

    const late = await browser.post('/api/auth/passkey/sign-in/options')
    pass(11)
    const answer = { response: authenticator.signIn(late.body) }
    expect((await browser.post('/api/auth/passkey/sign-in', answer)).status).toBe(400)
  })

  it('is refused when the server does not know it, or it was made elsewhere', async () => {
    const { deps, app, authenticator } = await started()
    const browser = openBrowser(app)
    expect((await browser.signIn(createAuthenticator(HOME))).status).toBe(404)

    saveSettings(deps.db, { address: 'https://grotti.example.org' })
    expect((await browser.signIn(authenticator)).status).toBe(404)
    expect(browser.cookies.has(SESSION_COOKIE)).toBe(false)
  })

  it('is refused when its signature is not right', async () => {
    const { app, authenticator } = await started()
    const browser = openBrowser(app)
    const { body } = await browser.post('/api/auth/passkey/sign-in/options')
    const signed = authenticator.signIn(body)
    const forged = createAuthenticator(HOME).signIn(body)
    const response = { ...signed, response: { ...signed.response, signature: forged.response.signature } }

    expect((await browser.post('/api/auth/passkey/sign-in', { response })).status).toBe(404)
  })

  it('does not let a paused person in', async () => {
    const { deps, app, authenticator, me } = await started()
    deps.db.update(account).set({ paused_at: '2026-12-27T12:00:00Z' }).where(eq(account.id, me.id)).run()

    expect((await openBrowser(app).signIn(authenticator)).status).toBe(403)
  })

  it('is added by the one who is signed in, for themselves', async () => {
    const { deps, app, elin, me } = await started()
    const { authenticator, status } = await elin.register({ for: 'add' })
    expect(status).toBe(200)
    expect((await elin.ask('GET', '/api/me/sign-ins')).body.sign_ins).toHaveLength(2)
    expect((await openBrowser(app).signIn(authenticator)).status).toBe(200)
    expect((await openBrowser(app).register({ for: 'add' })).status).toBe(401)

    const olle = openBrowser(app)
    olle.cookies.set(SESSION_COOKIE, makePerson(deps, 'Olle Ek').token)
    const options = await elin.post('/api/auth/passkey/register/options', { for: 'add' })
    const response = createAuthenticator(HOME).register(options.body)
    const taken = await olle.post('/api/auth/passkey/register', { door: { for: 'add' }, response })
    expect(taken.status).toBe(401)
    expect(
      deps.db
        .select()
        .from(passkey)
        .all()
        .map((one) => one.account_id),
    ).toEqual([me.id, me.id])
  })

  it('is not added by an app, whatever it may do', async () => {
    const { deps, app, me } = await started()
    const elin = { id: String(me.id), token: '', viewer: () => expect.fail('Not needed') }
    const phone = makeApp(deps, elin, { kind: 'phone', rights: ['account:write', 'server:write'] })
    const headers = { authorization: `Bearer ${phone.token}` }
    const asPhone = openBrowser(app)
    const put = async (url: string, body: object, method: 'POST' | 'PUT' = 'POST') =>
      (await asPhone.ask(method, url, body, headers)).status

    expect((await asPhone.ask('GET', '/api/me/sign-ins', undefined, headers)).status).toBe(200)
    expect(await put('/api/auth/passkey/register/options', { for: 'add' })).toBe(401)
    expect(await put('/api/auth/oidc/start', { for: 'add', lang: 'sv' })).toBe(401)
    const secrets = { settings: {}, secrets: { email_password: 'secret' } }
    expect(await put('/api/server/settings-and-secrets', secrets, 'PUT')).toBe(401)
  })

  it('signs out the other browsers when it is removed', async () => {
    const { app, elin, authenticator } = await started()
    const thief = openBrowser(app)
    await thief.signIn(authenticator)
    const [stolen] = (await elin.ask('GET', '/api/me/sign-ins')).body.sign_ins
    await elin.register({ for: 'add' })
    const remove = await app.inject({
      method: 'DELETE',
      url: `/api/me/sign-ins/${stolen.id}`,
      headers: {
        cookie: `${SESSION_COOKIE}=${elin.cookies.get(SESSION_COOKIE)}`,
        'sec-fetch-site': 'same-origin',
      },
    })

    expect(remove.statusCode).toBe(200)
    expect((await thief.ask('GET', '/api/me')).status).toBe(401)
    expect((await elin.ask('GET', '/api/me')).status).toBe(200)
  })

  it('is not taken for another purpose than it was asked for', async () => {
    const { deps, elin } = await started()
    saveSettings(deps.db, { who_can_join: 'anyone' })
    const options = await elin.post('/api/auth/passkey/register/options', { for: 'add' })
    const response = createAuthenticator(HOME).register(options.body)
    const door = { for: 'sign_up', name: 'Eve', lang: 'en' }

    expect((await elin.post('/api/auth/passkey/register', { door, response })).status).toBe(400)
  })
})

describe('someone who is locked out', () => {
  it('comes in once with a link from the superadmin, and is told who made it', async () => {
    const { now, pass } = clock()
    const { deps, app, elin } = await started({ now })
    const olle = makePerson(deps, 'Olle Ek')
    const makeLink = async () => {
      const { body } = await elin.post(`/api/server/users/${olle.id}/sign-in-link`)

      return new URL(body.url)
    }
    const link = await makeLink()
    expect([link.origin, link.pathname]).toEqual([HOME, '/sign-in/link'])

    const phone = openBrowser(app)
    const token = link.hash.slice(1)
    expect((await phone.post('/api/auth/link/read', { token })).body).toEqual({ name: 'Olle Ek' })
    expect((await phone.post('/api/auth/link/use', { token })).status).toBe(200)
    expect((await phone.ask('GET', '/api/me')).body.name).toBe('Olle Ek')
    expect((await phone.ask('GET', '/api/notices')).body.notices).toMatchObject([
      { kind: 'sign_in_link_made', by: { name: 'Elin Ek' } },
    ])
    expect((await phone.post('/api/auth/link/use', { token })).status).toBe(404)

    const late = { token: (await makeLink()).hash.slice(1) }
    pass(11)
    expect((await phone.post('/api/auth/link/use', late)).status).toBe(404)
  })

  it('cannot use the link for a phone in the browser', async () => {
    const { app, elin } = await started()
    const { body } = await elin.post('/api/me/phone-link')
    const token = new URL(body.url).hash.slice(1)

    expect(new URL(body.url).pathname).toBe('/app/link')
    expect((await openBrowser(app).post('/api/auth/link/use', { token })).status).toBe(404)
  })

  it('comes in as superadmin with a new setup code', async () => {
    const { now, pass } = clock()
    const { deps, app } = await started({ now })
    const codeIn = (said: string) => /Setup code: (\S+)/.exec(said)?.[1]
    const code = codeIn(newSetupCode(deps.db, undefined, now()))
    const browser = openBrowser(app)

    expect((await browser.post('/api/auth/link/use', { token: code })).status).toBe(404)
    expect((await browser.post('/api/auth/recover', { code: 'AAAA-AAAA' })).status).toBe(403)
    expect((await browser.post('/api/auth/recover', { code: code?.toLowerCase() })).status).toBe(200)
    expect((await browser.ask('GET', '/api/me')).body.name).toBe('Elin Ek')
    expect((await browser.post('/api/auth/recover', { code })).status).toBe(403)

    const late = codeIn(newSetupCode(deps.db, 'Elin Ek', now()))
    pass(61)
    expect((await browser.post('/api/auth/recover', { code: late })).status).toBe(403)
  })

  it('moves the server to the address where the new setup code is used', async () => {
    const { deps, app } = await started()
    const code = () => newSetupCode(deps.db, undefined, new Date()).slice(12, 21)
    const browser = openBrowser(app)
    const recover = async (body: Record<string, string>) =>
      (await browser.post('/api/auth/recover', body)).status
    const { address } = settingsOf(deps.db)

    expect(await recover({ code: code() })).toBe(200)
    expect(await recover({ code: 'AAAA-AAAA', address: 'https://new.example.org' })).toBe(403)
    expect(await recover({ code: code(), address: 'https://new.example.org/path' })).toBe(400)
    expect(settingsOf(deps.db).address).toBe(address)

    expect(await recover({ code: code(), address: 'https://new.example.org' })).toBe(200)
    expect(settingsOf(deps.db).address).toBe('https://new.example.org')
    expect((await browser.ask('GET', '/api/auth/state')).body.signed_in).toBe(true)
  })

  it('does not move the server for someone who is no longer superadmin', async () => {
    const { deps, app } = await started()
    const { address } = settingsOf(deps.db)
    const code = newSetupCode(deps.db, undefined, new Date()).slice(12, 21)
    deps.db.update(account).set({ role: 'admin' }).run()

    const body = { code, address: 'https://new.example.org' }
    expect((await openBrowser(app).post('/api/auth/recover', body)).status).toBe(200)
    expect(settingsOf(deps.db).address).toBe(address)
  })

  it('cannot guess the new setup code for long', async () => {
    const { deps, app } = await started()
    const browser = openBrowser(app)
    for (const _ of Array.from({ length: 10 })) {
      expect((await browser.post('/api/auth/recover', { code: 'AAAA-AAAA' })).status).toBe(403)
    }
    const code = newSetupCode(deps.db, undefined, new Date()).slice(12, 21)

    expect((await browser.post('/api/auth/recover', { code })).status).toBe(429)
  })

  it('gets a code only for a superadmin', async () => {
    const { deps } = await started()
    makePerson(deps, 'Olle Ek', 'admin')
    expect(() => newSetupCode(deps.db, 'Olle Ek', new Date())).toThrow('"Elin Ek"')

    makePerson(deps, 'Maja Ek', 'superadmin')
    expect(() => newSetupCode(deps.db, undefined, new Date())).toThrow('"Maja Ek"')
    expect(newSetupCode(deps.db, 'Maja Ek', new Date())).toContain('Maja Ek once')
  })
})

describe('being signed in', () => {
  it('is kept in a cookie that scripts and other sites cannot use', async () => {
    const deps = testDeps()
    const browser = openBrowser(buildApp(deps))
    const { set_cookie } = await browser.register(setupDoor(deps))

    expect(set_cookie).toEqual([
      expect.stringMatching(/^grotti_session=[\w-]{43}; Path=\/; Max-Age=7776000; HttpOnly; SameSite=Lax$/),
    ])
  })

  it('has a cookie for https only, when that is how people get here', async () => {
    const { deps, app, me } = await started()
    const address = 'https://grotti.example.org'
    saveSettings(deps.db, { address })
    const cookieWith = async (origin: string, headers: Record<string, string>) => {
      const code = newSetupCode(deps.db, undefined, new Date()).slice(12, 21)
      const { set_cookie } = await openBrowser(app, origin).ask(
        'POST',
        '/api/auth/recover',
        { code },
        headers,
      )

      return set_cookie[0]?.includes('Secure')
    }

    expect(me.name).toBe('Elin Ek')
    expect(await cookieWith(address, {})).toBe(true)
    expect(await cookieWith('http://192.168.1.2:3000', { 'x-forwarded-proto': 'https' })).toBe(true)
    expect(await cookieWith('http://192.168.1.2:3000', {})).toBe(false)
  })

  it('lasts as long as the person comes back', async () => {
    const { now, pass } = clock()
    const { elin } = await started({ now })
    const DAY = 24 * 60
    expect((await elin.ask('GET', '/api/me')).set_cookie).toEqual([])
    pass(60 * DAY)
    expect((await elin.ask('GET', '/api/me')).set_cookie).toHaveLength(1)
    pass(60 * DAY)
    expect((await elin.ask('GET', '/api/me')).status).toBe(200)
    pass(91 * DAY)
    expect((await elin.ask('GET', '/api/me')).status).toBe(401)
  })

  it('is noted, but not every time', async () => {
    const { now, pass } = clock()
    const { deps, elin, me } = await started({ now })
    const last = () => deps.db.select().from(account).where(eq(account.id, me.id)).get()?.last_here_at
    pass(4)
    await elin.ask('GET', '/api/me')
    expect(last()).toBe('2026-12-27T12:00:00.000Z')
    pass(4)
    await elin.ask('GET', '/api/me')
    expect(last()).toBe('2026-12-27T12:08:00.000Z')
  })

  it('ends when the person signs out', async () => {
    const { deps, app, elin } = await started()
    const copied = elin.cookies.get(SESSION_COOKIE) ?? ''
    expect((await elin.post('/api/auth/sign-out')).status).toBe(200)
    const thief = openBrowser(app)
    thief.cookies.set(SESSION_COOKIE, copied)

    expect((await thief.ask('GET', '/api/me')).status).toBe(401)
    expect(deps.db.select().from(session).all()).toEqual([])
  })
})

describe('the sign-in routes', () => {
  it('take nothing from another site', async () => {
    const { elin } = await started()
    for (const url of ['/api/auth/sign-out', '/api/auth/passkey/sign-in/options', '/api/auth/google/start']) {
      const answer = await elin.ask('POST', url, {}, { 'sec-fetch-site': 'cross-site' })
      expect([url, answer.status]).toEqual([url, 403])
    }
    expect((await elin.ask('GET', '/api/me')).status).toBe(200)
  })

  it('stop someone who asks all the time', async () => {
    const { app } = await started()
    const browser = openBrowser(app)
    const statuses = await Promise.all(
      Array.from(
        { length: 130 },
        async () => (await browser.post('/api/auth/passkey/sign-in/options')).status,
      ),
    )

    expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(5)
  })

  it('refuse what they cannot read', async () => {
    const { elin } = await started()

    expect((await elin.post('/api/auth/passkey/sign-in', { response: { id: 'x' } })).status).toBe(400)
    expect((await elin.post('/api/auth/passkey/register/options', { for: 'something' })).status).toBe(400)
    expect((await elin.post('/api/auth/other/start', { for: 'sign_in', lang: 'sv' })).status).toBe(400)
    const response = { id: 'x', response: { clientDataJSON: 'bm90IGpzb24' } }
    expect((await elin.post('/api/auth/passkey/sign-in', { response })).status).toBe(400)
  })
})

describe('the secrets', () => {
  it('are saved by a superadmin and never shown', async () => {
    const { deps, app, elin } = await started()
    const secrets = { settings: {}, secrets: { google_client_secret: 'very secret' } }
    const olle = openBrowser(app)
    olle.cookies.set(SESSION_COOKIE, makePerson(deps, 'Olle Ek', 'admin').token)

    expect((await olle.ask('PUT', '/api/server/settings-and-secrets', secrets)).status).toBe(403)
    expect((await openBrowser(app).ask('PUT', '/api/server/settings-and-secrets', secrets)).status).toBe(401)
    expect((await elin.ask('PUT', '/api/server/settings-and-secrets', secrets)).status).toBe(200)
    expect(
      (
        await elin.ask('PUT', '/api/server/settings-and-secrets', {
          settings: {},
          secrets: { email_password: '' },
        })
      ).status,
    ).toBe(400)

    const { body } = await elin.ask('GET', '/api/server/settings')
    expect(body).toMatchObject({ google_secret_saved: true, oidc_secret_saved: false })
    expect(JSON.stringify(body)).not.toContain('very secret')
    expect(JSON.stringify(deps.db.$client.prepare('select * from setting').all())).not.toContain(
      'very secret',
    )
  })

  it('are forgotten when the server they belong to changes', async () => {
    const { elin } = await started()
    const save = (settings: object, secrets: object = {}) =>
      elin.ask('PUT', '/api/server/settings-and-secrets', { settings, secrets })
    const mail = { email_on: true, email_server: 'mail.example.org', email_sender: 'grotti@example.org' }
    const own = { oidc_on: true, oidc_name: 'Ekens id', oidc_client_id: 'grotti' }

    expect((await save(mail, { email_password: 'hush' })).body.email_password_saved).toBe(true)
    expect((await save({ email_sender: 'mill@example.org' })).body.email_password_saved).toBe(true)
    expect((await save({ email_server: 'mail.evil.example' })).body.email_password_saved).toBe(false)

    const at = (oidc_address: string) => ({ ...own, oidc_address })
    expect((await save(at('https://id.example.org'), { oidc_client_secret: 'hush' })).status).toBe(200)
    expect((await save(at('https://id.evil.example'))).status).toBe(409)
    expect((await elin.ask('GET', '/api/server/settings')).body).toMatchObject({
      oidc_address: 'https://id.example.org',
      oidc_secret_saved: true,
    })
    expect((await save(at('https://id.new.example'), { oidc_client_secret: 'new' })).status).toBe(200)
  })
})
