import type { ProviderDoor } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Deps } from '../deps.ts'

import { buildApp } from '../app.ts'
import { account, identity } from '../db/schema.ts'
import { SESSION_COOKIE } from '../gateway/request.ts'
import { saveSecret, saveSettings } from '../services/settings.ts'
import { openBrowser } from '../testing/browser.ts'
import { testDeps } from '../testing/harness.ts'
import { makeHousehold, makePerson } from '../testing/people.ts'
import { pngOf } from '../testing/pictures.ts'
import { createSignInService } from '../testing/sign-in-service.ts'

const HOME = 'http://localhost:3000'

const services = {
  google: { issuer: 'https://accounts.google.com', client: 'google-client' },
  oidc: { issuer: 'https://id.example.org', client: 'own-client' },
}

const started = (
  key: 'google' | 'oidc' = 'oidc',
  takes?: Parameters<typeof createSignInService>[2],
  overrides: Partial<Deps> = {},
) => {
  const service = createSignInService(services[key].issuer, services[key].client, takes)
  const deps = testDeps({}, { fetch: service.fetching, ...overrides })
  saveSettings(deps.db, {
    address: HOME,
    google_on: true,
    google_client_id: services.google.client,
    oidc_on: true,
    oidc_name: 'Ekens id',
    oidc_address: services.oidc.issuer,
    oidc_client_id: services.oidc.client,
  })
  saveSecret(deps, 'google_client_secret', 'google-secret')
  saveSecret(deps, 'oidc_client_secret', 'own-secret')
  const app = buildApp(deps)
  const elin = makePerson(deps, 'Elin Ek', 'superadmin')
  const asElin = openBrowser(app)
  asElin.cookies.set(SESSION_COOKIE, elin.token)

  const go = async (door: ProviderDoor, browser = openBrowser(app)) => {
    const { status, body } = await browser.post(`/api/auth/${key}/start`, door)
    if (status !== 200) return { browser, status, location: undefined }
    const answer = await browser.ask('GET', service.approve(body.url), undefined, {
      'sec-fetch-site': 'cross-site',
    })

    return { browser, status: answer.status, location: answer.location }
  }

  const who = async (browser: ReturnType<typeof openBrowser>) =>
    (await browser.ask('GET', '/api/me')).body.name

  return { service, deps, app, elin, asElin, go, who }
}

describe('signing in with another service', () => {
  it('works after adding it to the account', async () => {
    const { service, asElin, go, who } = started()
    service.knows({ sub: 'elin', email: 'elin@example.org', name: 'Elin' })

    expect((await go({ for: 'sign_in', lang: 'sv' })).location).toBe('/sign-in?problem=not_linked')
    expect((await go({ for: 'add', lang: 'sv' }, asElin)).location).toBe('/account')
    expect((await asElin.ask('GET', '/api/me/sign-ins')).body.sign_ins).toMatchObject([
      { kind: 'oidc', name: 'elin@example.org', works: true },
    ])

    const { browser, location } = await go({ for: 'sign_in', lang: 'sv', next: '/connect?client_id=1' })
    expect(location).toBe('/connect?client_id=1')
    expect(await who(browser)).toBe('Elin Ek')
  })

  it('asks as the standard says, with the secret only to the service', async () => {
    const { service, asElin } = started()
    const { body } = await asElin.post('/api/auth/oidc/start', { for: 'add', lang: 'sv' })
    const url = new URL(body.url)

    expect(url.href.startsWith('https://id.example.org/authorize?')).toBe(true)
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'own-client',
      redirect_uri: `${HOME}/api/auth/oidc/callback`,
      response_type: 'code',
      code_challenge_method: 'S256',
      scope: 'openid email profile',
    })
    expect(url.href).not.toContain('own-secret')

    await asElin.ask('GET', service.approve(body.url))
    const token = service.seen.find(({ path }) => path === '/token')
    const [, basic = ''] = token?.authorization?.split(' ') ?? []
    expect(decodeURIComponent(atob(basic))).toBe('own-client:own-secret')
    expect(token?.body).toContain('code_verifier=')
  })

  it('gives the secret in the way that the service takes', async () => {
    for (const takes of [
      { takes: ['client_secret_post'] },
      { takes: ['client_secret_basic', 'client_secret_post'], refuses: 'basic' as const },
    ]) {
      const { service, asElin, go } = started('oidc', takes)
      expect((await go({ for: 'add', lang: 'sv' }, asElin)).location).toBe('/account')
      expect(service.seen.filter(({ path }) => path === '/token').at(-1)).toMatchObject({
        authorization: null,
        body: expect.stringContaining('client_secret=own-secret'),
      })
    }
  })

  it('never shows the email address as the name, when the service gives no other name', async () => {
    for (const names of [{}, { preferred_username: 'olle@example.org' }, { name: 'olle@example.org' }]) {
      const { service, asElin, go, who } = started()
      const { token } = (await asElin.post('/api/invites', { to: 'server' })).body
      service.knows({ sub: 'olle', email: 'olle@example.org', ...names })

      expect(await who((await go({ for: 'join', token, lang: 'sv' })).browser)).toBe('Grotti')
    }
  })

  it('makes an account from an invitation', async () => {
    const { service, deps, elin, asElin, go, who } = started('google')
    const household_id = makeHousehold(deps, { runs: [elin] })
    const invited = await asElin.post('/api/invites', { to: 'household', household_id })
    const { token } = invited.body
    service.knows({ sub: 'olle', email: 'olle@example.org', email_verified: true, name: 'Olle Ek' })

    const { browser, location } = await go({ for: 'join', token, lang: 'sv', own_lang: 'en' })
    expect(location).toBe(`/?household=${household_id}`)
    expect((await browser.ask('GET', '/api/me')).body).toMatchObject({
      name: 'Olle Ek',
      email: 'olle@example.org',
      lang: 'en',
      lang_from: 'person',
      role: 'user',
    })
    expect((await go({ for: 'join', token, lang: 'en' })).status).toBe(404)

    expect(await who((await go({ for: 'sign_in', lang: 'sv' })).browser)).toBe('Olle Ek')
  })

  it('takes an invitation for someone who has an account already', async () => {
    const { service, deps, elin, asElin, go } = started()
    service.knows({ sub: 'elin', name: 'Elin' })
    await go({ for: 'add', lang: 'sv' }, asElin)
    const olle = makePerson(deps, 'Olle Ek')
    const household_id = makeHousehold(deps, { name: 'Stugan', runs: [olle] })
    const asOlle = openBrowser(buildApp(deps))
    asOlle.cookies.set(SESSION_COOKIE, olle.token)
    const { body } = await asOlle.post('/api/invites', { to: 'household', household_id })

    const { location } = await go({ for: 'join', token: body.token, lang: 'sv' })
    expect(location).toBe(`/?household=${household_id}`)
    expect(deps.db.select().from(account).all()).toHaveLength(2)
    expect((await asElin.ask('GET', `/api/households/${household_id}`)).body.members).toMatchObject([
      { person: { id: olle.id } },
      { person: { id: elin.id } },
    ])
  })

  it('goes on to where the phone asked to sign in, after joining', async () => {
    const { service, asElin, elin, deps, go } = started()
    const household_id = makeHousehold(deps, { runs: [elin] })
    const invite = async () =>
      (await asElin.post('/api/invites', { to: 'household', household_id })).body.token
    const next = '/oauth/authorize?client_id=grotti-android&state=a%2Bb'
    service.knows({ sub: 'olle', name: 'Olle Ek' })

    const asNew = await go({ for: 'join', token: await invite(), lang: 'sv', next })
    expect(asNew.location).toBe(next)
    const asKnown = await go({ for: 'join', token: await invite(), lang: 'sv', next })
    expect(asKnown.location).toBe(next)
    const elsewhere = await go({ for: 'join', token: await invite(), lang: 'sv', next: '//evil.example.org' })
    expect(elsewhere.location).toBe('/')
  })

  it('makes an account for anyone only when the server allows it', async () => {
    const { service, deps, go, who } = started()
    service.knows({ sub: 'nils' }, { sub: 'nils', name: 'Nils Berg', email: 'nils@example.org' })
    expect((await go({ for: 'sign_up', lang: 'sv' })).status).toBe(403)

    saveSettings(deps.db, { who_can_join: 'anyone' })
    const { browser, location } = await go({ for: 'sign_up', lang: 'sv', next: '/connect?client_id=1' })
    expect(await who(browser)).toBe('Nils Berg')
    expect(location).toBe('/connect?client_id=1')
    expect(await who((await go({ for: 'sign_up', name: 'Somebody', lang: 'sv' })).browser)).toBe('Nils Berg')
  })

  it('never takes an account because the email address is the same', async () => {
    const { service, deps, go } = started()
    deps.db.update(account).set({ email: 'elin@example.org' }).run()
    service.knows({ sub: 'someone-else', email: 'elin@example.org', email_verified: true })

    expect((await go({ for: 'sign_in', lang: 'sv' })).location).toBe('/sign-in?problem=not_linked')
  })

  it('does not believe an address that the service has not checked', async () => {
    const { service, deps, asElin, go } = started()
    service.knows({ sub: 'elin', email: 'king@example.org', email_verified: false, name: 'Elin' })
    await go({ for: 'add', lang: 'sv' }, asElin)

    expect(deps.db.select().from(identity).all()).toMatchObject([{ email: null, name: 'Elin' }])
  })

  it('keeps one login for one account', async () => {
    const { service, deps, app, asElin, go } = started()
    service.knows({ sub: 'shared' })
    await go({ for: 'add', lang: 'sv' }, asElin)
    const asOlle = openBrowser(app)
    asOlle.cookies.set(SESSION_COOKIE, makePerson(deps, 'Olle Ek').token)

    expect((await go({ for: 'add', lang: 'sv' }, asOlle)).location).toBe('/account?problem=taken')
  })

  it('does not let a paused person in', async () => {
    const { service, deps, asElin, go } = started()
    service.knows({ sub: 'elin' })
    await go({ for: 'add', lang: 'sv' }, asElin)
    deps.db.update(account).set({ paused_at: '2026-12-27T12:00:00Z' }).run()

    expect((await go({ for: 'sign_in', lang: 'sv' })).location).toBe('/sign-in?problem=paused')
  })

  it('fails when the answer is not meant for this server or this question', async () => {
    const { service, asElin, go } = started()
    service.knows({ sub: 'elin' })
    for (const lie of [
      { iss: 'https://evil.example' },
      { aud: 'another-client' },
      { nonce: 'another-question' },
      { exp: 1 },
    ]) {
      service.lies(lie)
      expect((await go({ for: 'add', lang: 'sv' }, asElin)).location).toBe('/account?problem=provider_failed')
    }
    service.lies({})
    expect((await go({ for: 'add', lang: 'sv' }, asElin)).location).toBe('/account')
  })

  it('only works in the browser that asked, once', async () => {
    const { service, app, asElin } = started()
    service.knows({ sub: 'eve' })
    const eve = openBrowser(app)
    const { body } = await eve.post('/api/auth/oidc/start', { for: 'sign_in', lang: 'sv' })
    const callback = service.approve(body.url)

    expect((await openBrowser(app).ask('GET', callback)).location).toBe('/sign-in?problem=provider_failed')
    const flow = eve.cookies.get('grotti_flow') ?? ''
    service.knows({ sub: 'elin' })
    const again = await eve.post('/api/auth/oidc/start', { for: 'sign_in', lang: 'sv' })
    const answer = service.approve(again.body.url)
    const kept = eve.cookies.get('grotti_flow') ?? ''
    expect(kept).not.toBe(flow)
    expect((await eve.ask('GET', answer)).location).toBe('/sign-in?problem=not_linked')
    eve.cookies.set('grotti_flow', kept)
    expect((await eve.ask('GET', answer)).location).toBe('/sign-in?problem=provider_failed')
    expect((await asElin.ask('GET', '/api/me/sign-ins')).body.sign_ins).toEqual([])
  })

  it('adds nothing to an account that somebody else is signed in to', async () => {
    const { service, deps, asElin } = started()
    service.knows({ sub: 'elin' })
    const { body } = await asElin.post('/api/auth/oidc/start', { for: 'add', lang: 'sv' })
    asElin.cookies.set(SESSION_COOKIE, makePerson(deps, 'Olle Ek').token)

    expect((await asElin.ask('GET', service.approve(body.url))).location).toBe(
      '/sign-in?problem=not_signed_in',
    )
    expect(deps.db.select().from(identity).all()).toEqual([])
  })

  it('leads back to where the person was when it fails', async () => {
    const { deps, elin, asElin, app, service } = started()
    const { token } = (
      await asElin.post('/api/invites', {
        to: 'household',
        household_id: makeHousehold(deps, { runs: [elin] }),
      })
    ).body
    const cancelled = async (door: object) => {
      const browser = openBrowser(app)
      const { body } = await browser.post('/api/auth/oidc/start', door)
      const state = new URL(service.approve(body.url), HOME).searchParams.get('state')

      return (await browser.ask('GET', `/api/auth/oidc/callback?error=access_denied&state=${state}`)).location
    }

    expect(await cancelled({ for: 'join', token, lang: 'sv' })).toBe('/join?problem=provider_failed')
    expect(await cancelled({ for: 'sign_in', lang: 'sv', next: '/connect?client_id=1' })).toBe(
      '/sign-in?problem=provider_failed&next=%2Fconnect%3Fclient_id%3D1',
    )
    expect(await cancelled({ for: 'sign_in', lang: 'sv', next: '/x?a=€' })).toBe(
      '/sign-in?problem=provider_failed',
    )
  })

  it('takes an invitation from someone with an account also when nobody new can join', async () => {
    const { service, deps, asElin, go } = started()
    service.knows({ sub: 'elin' })
    await go({ for: 'add', lang: 'sv' }, asElin)
    const olle = makePerson(deps, 'Olle Ek')
    const asOlle = openBrowser(buildApp(deps))
    asOlle.cookies.set(SESSION_COOKIE, olle.token)
    const household_id = makeHousehold(deps, { runs: [olle] })
    const { token } = (await asOlle.post('/api/invites', { to: 'household', household_id })).body
    saveSettings(deps.db, { who_can_join: 'nobody' })

    expect((await go({ for: 'join', token, lang: 'sv' })).location).toBe(`/?household=${household_id}`)
  })

  it('sends nobody to another site afterwards', async () => {
    const { service, asElin, go } = started()
    service.knows({ sub: 'elin' })
    await go({ for: 'add', lang: 'sv' }, asElin)

    expect((await go({ for: 'sign_in', lang: 'sv', next: '//evil.example/x' })).location).toBe('/')
  })

  it('is refused when it is turned off or does not answer', async () => {
    const { deps, app } = started('google')
    const start = async (key: string) =>
      (await openBrowser(app).post(`/api/auth/${key}/start`, { for: 'sign_in', lang: 'sv' })).status

    expect(await start('oidc')).toBe(502)
    saveSettings(deps.db, { oidc_on: false })
    expect(await start('oidc')).toBe(409)
    expect(await start('google')).toBe(200)
    expect((await openBrowser(app).ask('GET', '/api/auth/state')).body).toMatchObject({
      google: true,
      oidc: null,
    })
  })
})

describe('the picture of a Google account', () => {
  const address = 'https://lh3.googleusercontent.com/a/elin=s96-c'
  const elinAt = (picture: string | undefined) => ({
    sub: 'elin',
    email: 'elin@example.org',
    name: 'Elin Ek',
    ...(picture === undefined ? {} : { picture }),
  })

  const outside = () => {
    const held: { content: Buffer; status: number; fails: boolean; asked: string[]; meanwhile: () => void } =
      {
        content: pngOf(256),
        status: 200,
        fails: false,
        asked: [],
        meanwhile: () => {},
      }
    const ask_outside: Deps['ask_outside'] = (url) => {
      held.asked.push(url.href)
      held.meanwhile()

      return held.fails
        ? Promise.reject(new Error('No way there'))
        : Promise.resolve({ status: held.status, body: '', content: held.content })
    }

    return { held, ask_outside }
  }

  const connected = async (key: 'google' | 'oidc' = 'google') => {
    const { held, ask_outside } = outside()
    const all = started(key, undefined, { ask_outside })
    const { service, asElin, go } = all
    const me = async () => (await asElin.ask('GET', '/api/me')).body
    service.knows(elinAt(address))
    await go({ for: 'add', lang: 'sv' }, asElin)

    return { ...all, held, me }
  }

  it('is saved on the server when Google is connected', async () => {
    const { asElin, held, me } = await connected()
    const { picture, google_picture } = await me()

    expect(held.asked).toEqual(['https://lh3.googleusercontent.com/a/elin=s256-c'])
    expect(picture).toEqual(expect.any(String))
    expect(google_picture).toBe(picture)
    expect((await asElin.ask('GET', `/api/pictures/${picture}`)).status).toBe(200)
  })

  it('comes to those who had connected before, the next time they sign in', async () => {
    const { service, go, held, me } = await connected()
    const { picture: first } = await me()
    await go({ for: 'sign_in', lang: 'sv' })
    expect((await me()).picture).toBe(first)

    held.content = pngOf(200)
    await go({ for: 'sign_in', lang: 'sv' })
    const { picture: second } = await me()
    expect(second).not.toBe(first)

    service.knows(elinAt(undefined))
    await go({ for: 'sign_in', lang: 'sv' })
    expect((await me()).picture).toBe(second)
  })

  it('never stops anyone from signing in', async () => {
    const { service, go, held, me, who } = await connected()
    const { picture } = await me()
    const signsIn = async () =>
      expect(await who((await go({ for: 'sign_in', lang: 'sv' })).browser)).toBe('Elin Ek')

    held.fails = true
    await signsIn()
    held.fails = false
    held.status = 404
    await signsIn()
    held.status = 200
    held.content = Buffer.from('<html>')
    await signsIn()
    service.knows(elinAt('not an address'))
    await signsIn()

    expect((await me()).picture).toBe(picture)
  })

  it('lets nobody in whose account is paused while it is fetched', async () => {
    const { deps, go, held, me, who } = await connected()
    const { id } = await me()
    held.meanwhile = () =>
      deps.db.update(account).set({ paused_at: deps.now().toISOString() }).where(eq(account.id, id)).run()
    const { browser } = await go({ for: 'sign_in', lang: 'sv' })
    deps.db.update(account).set({ paused_at: null }).where(eq(account.id, id)).run()

    expect(await who(browser)).toBeUndefined()
  })

  it('goes when Google is disconnected', async () => {
    const { asElin, deps, me } = await connected()
    deps.db
      .insert(identity)
      .values({
        provider: 'oidc:https://id.example.org/',
        subject: 'elin',
        account_id: (await me()).id,
        created_at: deps.now().toISOString(),
      })
      .run()
    const { sign_ins } = (await asElin.ask('GET', '/api/me/sign-ins')).body
    const google = sign_ins.find((one: { kind: string }) => one.kind === 'google')
    expect((await asElin.ask('DELETE', `/api/me/sign-ins/${google.id}`)).status).toBe(200)

    expect(await me()).not.toHaveProperty('picture')
    expect(await me()).not.toHaveProperty('google_picture')
  })

  it('is not asked for at another service', async () => {
    const { held, me } = await connected('oidc')

    expect(held.asked).toEqual([])
    expect(await me()).not.toHaveProperty('picture')
  })
})
