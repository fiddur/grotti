import type { ConnectAnswer } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Deps } from '../deps.ts'

import { buildApp } from '../app.ts'
import { account, change, connection, connectionList, deviceLink, member } from '../db/schema.ts'
import { feedersOf } from '../services/feeders.ts'
import { saveSettings } from '../services/settings.ts'
import {
  askForTokens,
  asking,
  BACK,
  codeFor,
  connectApp,
  decideOn,
  read,
  register,
  VERIFIER,
  webHeaders,
} from '../testing/connecting.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { mintToken } from '../tokens.ts'

const MINUTE = 60 * 1000

const DAY = 24 * 60 * MINUTE

const start = () => {
  const clock = { time: Date.parse('2026-12-27T12:00:00Z') }
  const deps = testDeps({}, { now: () => new Date(clock.time) })

  return { clock, deps, app: buildApp(deps), olle: makePerson(deps, 'Olle Ek') }
}

type App = ReturnType<typeof buildApp>

const meWith = async (app: App, token = '') => {
  const answer = await app.inject({ url: '/api/me', headers: { authorization: `Bearer ${token}` } })

  return answer.statusCode
}

const renewWith = (app: App, client_id: string, refresh_token = '') =>
  askForTokens(app, { grant_type: 'refresh_token', client_id, refresh_token })

const connections = ({ db }: Deps) => db.select().from(connection).all()

const asked = (answer: ConnectAnswer) => {
  if (answer.state !== 'ask') throw new Error(`Got ${JSON.stringify(answer)}`)

  return answer
}

describe('finding out how to connect', () => {
  it('starts at the API or at MCP, which say where to go', async () => {
    const { app } = start()
    const headers = { host: 'grotti.example.org' }
    const [api, mcp] = await Promise.all(
      ['/api/me', '/mcp'].map((url) => app.inject({ method: url === '/mcp' ? 'POST' : 'GET', url, headers })),
    )

    expect(api?.headers['www-authenticate']).toBe(
      'Bearer resource_metadata="http://grotti.example.org/.well-known/oauth-protected-resource"',
    )
    expect(mcp?.headers['www-authenticate']).toBe(
      'Bearer resource_metadata="http://grotti.example.org/.well-known/oauth-protected-resource/mcp"',
    )
  })

  it('uses the address in the settings, whatever the request says', async () => {
    const { app, deps } = start()
    saveSettings(deps.db, { address: 'https://grotti.example.org' })
    const answer = async (url: string) =>
      (await app.inject({ url, headers: { host: 'evil.example' } })).json()

    expect(await answer('/.well-known/oauth-protected-resource/mcp')).toMatchObject({
      resource: 'https://grotti.example.org/mcp',
      authorization_servers: ['https://grotti.example.org'],
    })
    expect(await answer('/.well-known/oauth-authorization-server')).toMatchObject({
      issuer: 'https://grotti.example.org',
      token_endpoint: 'https://grotti.example.org/oauth/token',
      code_challenge_methods_supported: ['S256'],
      client_id_metadata_document_supported: true,
    })
  })

  it('never offers account:write', async () => {
    const answers = await Promise.all(
      ['oauth-protected-resource/mcp', 'oauth-authorization-server'].map((name) =>
        start().app.inject(`/.well-known/${name}`),
      ),
    )
    for (const answer of answers) expect(answer.json().scopes_supported).not.toContain('account:write')
  })

  it('stops one network from registering apps without end', async () => {
    const { app } = start()
    const answers = await Promise.all(
      Array.from({ length: 61 }, () =>
        app.inject({ method: 'POST', url: '/oauth/register', payload: { redirect_uris: [BACK] } }),
      ),
    )

    expect(answers.filter(({ statusCode }) => statusCode === 201)).toHaveLength(60)
    expect(answers.at(-1)?.statusCode).toBe(429)
  })
})

describe('asking the person', () => {
  it('sends them to the approval page with everything the app said', async () => {
    const { app } = start()
    const answer = await app.inject('/oauth/authorize?client_id=app_1&state=a%20b')

    expect([answer.statusCode, answer.headers.location]).toEqual([
      302,
      '/connect?client_id=app_1&state=a%20b',
    ])
  })

  it('cannot be shown inside another site', async () => {
    const { app } = start()

    for (const url of ['/oauth/authorize?client_id=app_1', '/connect?client_id=app_1']) {
      const { headers } = await app.inject(url)
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
    }
  })

  it('needs someone who is signed in on the web', async () => {
    const { app, deps, olle } = start()
    const phone = makeApp(deps, olle, { kind: 'phone', rights: ['account:write'] })
    const query = asking(await register(app))
    const headers = { authorization: `Bearer ${phone.token}` }

    expect((await app.inject(`/oauth/request?${query}`)).statusCode).toBe(401)
    expect((await app.inject({ url: `/oauth/request?${query}`, headers })).statusCode).toBe(401)
    const decision = await app.inject({
      method: 'POST',
      url: '/oauth/decision',
      headers,
      payload: { query, reach: null },
    })
    expect(decision.statusCode).toBe(401)
  })

  it('says who asks, for what, and what there is to choose', async () => {
    const { app, deps, olle } = start()
    const elin = makePerson(deps, 'Elin Ek')
    const household_id = makeHousehold(deps, { runs: [elin], members: [olle] })
    const list_id = makeList(deps, { maker: elin, household_id })
    makeList(deps, { name: 'Elins egen', maker: elin })
    const answer = asked(await read(app, olle, asking(await register(app), { scope: 'lists:write made:up' })))

    expect(answer).toMatchObject({
      app: { kind: 'app', name: 'Byggvir', address: 'byggvir.example', described_by: null },
      person: 'Olle Ek',
      asks: ['lists:read', 'lists:add', 'lists:write'],
      suggested: { every_list: false, list_ids: [list_id], every_household: false },
    })
    expect(answer.options.lists).toEqual([{ id: list_id, name: 'Veckohandling', household_name: 'Ekbacken' }])
    expect(answer.options.households).toEqual([{ id: household_id, name: 'Ekbacken' }])
  })

  it('picks nothing for them when there are more than one', async () => {
    const { app, deps, olle } = start()
    makeList(deps, { maker: olle })
    makeList(deps, { name: 'Byggvaror', maker: olle })

    expect(asked(await read(app, olle, asking(await register(app)))).suggested.list_ids).toEqual([])
  })

  it('suggests the same as last time', async () => {
    const { app, deps, olle } = start()
    const list_id = makeList(deps, { maker: olle })
    makeList(deps, { name: 'Byggvaror', maker: olle })
    const query = asking(await register(app))
    await codeFor(app, olle, query, { list_ids: [list_id] })

    expect(asked(await read(app, olle, query)).suggested).toMatchObject({
      every_list: false,
      list_ids: [list_id],
    })
  })

  it('suggests nothing from someone else’s connection', async () => {
    const { app, deps, olle } = start()
    const elin = makePerson(deps, 'Elin Ek')
    const query = asking(await register(app))
    await codeFor(app, elin, query, { every_list: true })

    expect(asked(await read(app, olle, query)).suggested.every_list).toBe(false)
    expect(asked(await read(app, elin, query)).suggested.every_list).toBe(true)
  })

  it('never saves a household that the page did not show', async () => {
    const { app, deps, olle } = start()
    makeHousehold(deps, { runs: [olle] })
    const client_id = await register(app)
    await codeFor(app, olle, asking(client_id), { rights: ['pantry:read'], every_household: true })
    const { suggested } = asked(await read(app, olle, asking(client_id, { scope: 'lists:read' })))
    expect(suggested).toMatchObject({ every_household: false, household_ids: [] })

    await decideOn(app, olle, asking(client_id, { scope: 'lists:read' }), {
      rights: ['lists:read'],
      every_household: true,
    })
    expect(connections(deps).map(({ every_household }) => every_household)).toEqual([true, false])
  })

  it('offers the server only to an admin, and never by itself', async () => {
    const { app, deps, olle } = start()
    const query = asking(await register(app), { scope: 'lists:read server:write account:write' })
    const admin = asked(await read(app, makePerson(deps, 'Elin', 'admin'), query))

    expect(asked(await read(app, olle, query)).asks).toEqual(['lists:read'])
    expect(admin.asks).toEqual(['lists:read', 'server:write'])
    expect(admin.suggested.rights).toEqual(['lists:read'])
  })

  it('stays on the page when it cannot tell where to send them back', async () => {
    const { app, olle } = start()
    const client_id = await register(app)

    expect(await read(app, olle, asking('app_made-up'))).toEqual({ state: 'problem', problem: 'unknown_app' })
    expect(await read(app, olle, asking(client_id, { redirect_uri: 'https://evil.example/back' }))).toEqual({
      state: 'problem',
      problem: 'wrong_address',
    })
    const decision = await decideOn(
      app,
      olle,
      asking(client_id, { redirect_uri: 'https://evil.example/back' }),
    )
    expect([decision.statusCode, decision.json().url]).toEqual([400, undefined])
  })

  it.each([
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge: 'short' }, 'invalid_request'],
    [{ resource: 'https://other.example/api' }, 'invalid_target'],
    [{ scope: 'account:write' }, 'invalid_scope'],
  ])('sends them back when the app asks wrongly: %j', async (more, error) => {
    const { app, olle } = start()
    const query = asking(await register(app), more)
    const url = `${BACK}?${new URLSearchParams({ error, state: 'a state', iss: 'http://localhost' }).toString()}`

    expect(await read(app, olle, query)).toEqual({
      state: 'back',
      because: 'asked_wrongly',
      app: { kind: 'app', name: 'Byggvir', address: 'byggvir.example', described_by: null },
      url,
    })
    expect((await decideOn(app, olle, query)).json()).toEqual({ url })
  })

  it('stops when the server has switched it off', async () => {
    const { app, deps, olle } = start()
    const query = asking(await register(app))
    const assistant = `${query}&resource=${encodeURIComponent('http://localhost/mcp')}`
    saveSettings(deps.db, { apps_on: false })

    expect(await read(app, olle, query)).toEqual({ state: 'problem', problem: 'switched_off' })
    expect(await read(app, olle, assistant)).toMatchObject({ state: 'ask', app: { kind: 'assistant' } })
    saveSettings(deps.db, { apps_on: true, mcp_on: false })
    expect(await read(app, olle, assistant)).toEqual({ state: 'problem', problem: 'switched_off' })
  })
})

describe('the answer', () => {
  it('no goes back to the app and leaves nothing behind', async () => {
    const { app, deps, olle } = start()
    const { url } = (await decideOn(app, olle, asking(await register(app)), null)).json()

    expect(url).toBe(`${BACK}?error=access_denied&state=a+state&iss=http%3A%2F%2Flocalhost`)
    expect(connections(deps)).toEqual([])
  })

  it('yes gives a code, and the code gives tokens for just that', async () => {
    const { app, deps, olle } = start()
    const list_id = makeList(deps, { maker: olle })
    const { status, access_token, scope } = await connectApp(app, olle, {
      rights: ['lists:add'],
      list_ids: [list_id],
    })
    const answer = await app.inject({ url: '/api/me', headers: { authorization: `Bearer ${access_token}` } })

    expect([status, scope]).toEqual([200, 'lists:add'])
    expect(answer.json()).toMatchObject({
      name: 'Olle Ek',
      app: 'Byggvir',
      rights: ['lists:add'],
      email: null,
    })
    expect(deps.db.select().from(connectionList).all()).toMatchObject([{ list_id }])
  })

  it('cannot give more than the app asked for, or nothing', async () => {
    const { app, olle } = start()
    const query = asking(await register(app), { scope: 'lists:read' })
    const status = async (...rights: ('lists:read' | 'lists:write' | 'account:write')[]) =>
      (await decideOn(app, olle, query, { rights })).statusCode

    expect(await status('lists:read')).toBe(200)
    expect(await status('lists:write')).toBe(400)
    expect(await status('account:write')).toBe(400)
    expect(await status()).toBe(400)
  })

  it('cannot give the server without being an admin, or keep it after', async () => {
    const { app, deps, olle } = start()
    const admin = makePerson(deps, 'Elin', 'admin')
    const client_id = await register(app)
    const query = asking(client_id, { scope: 'lists:read server:write' })
    const rights = ['lists:read', 'server:write'] as const
    expect((await decideOn(app, olle, query, { rights: [...rights] })).statusCode).toBe(403)
    expect(await read(app, olle, asking(client_id, { scope: 'server:write' }))).toMatchObject({
      state: 'back',
      because: 'not_yours_to_give',
    })

    const code = await codeFor(app, admin, query, { rights: [...rights] })
    deps.db.update(account).set({ role: 'user' }).where(eq(account.id, admin.id)).run()
    const fields = { grant_type: 'authorization_code', client_id, code, code_verifier: VERIFIER }
    expect((await askForTokens(app, fields)).scope).toBe('lists:read')
  })

  it('cannot give what the person does not see', async () => {
    const { app, deps, olle } = start()
    const nils = makePerson(deps, 'Nils Berg')
    const household_id = makeHousehold(deps, { runs: [nils] })
    const list_id = makeList(deps, { maker: nils, household_id })
    const query = asking(await register(app))

    expect((await decideOn(app, olle, query, { list_ids: [list_id] })).statusCode).toBe(404)
    expect((await decideOn(app, olle, query, { household_ids: [household_id] })).statusCode).toBe(404)
    expect(connections(deps)).toEqual([])
  })

  it('cannot come from another site', async () => {
    const { app, olle } = start()
    const query = asking(await register(app))
    const decision = await app.inject({
      method: 'POST',
      url: '/oauth/decision',
      headers: { ...webHeaders(olle), 'sec-fetch-site': 'cross-site' },
      payload: { query, reach: null },
    })

    expect(decision.statusCode).toBe(401)
  })
})

describe('the code', () => {
  const given = async () => {
    const { app, clock, deps, olle } = start()
    const client_id = await register(app)
    const code = await codeFor(app, olle, asking(client_id))
    const spend = (more: Record<string, string> = {}) =>
      askForTokens(app, {
        grant_type: 'authorization_code',
        client_id,
        code,
        code_verifier: VERIFIER,
        redirect_uri: BACK,
        ...more,
      })

    return { app, clock, deps, olle, spend }
  }

  it('works once, and ends what it gave when it comes back', async () => {
    const { app, spend } = await given()
    const { status, access_token } = await spend()

    expect(status).toBe(200)
    expect(await meWith(app, access_token)).toBe(200)
    expect(await spend()).toEqual({ status: 400, error: 'invalid_grant' })
    expect(await meWith(app, access_token)).toBe(401)
  })

  it('is not for another server, and an unknown app has to register again', async () => {
    const { spend } = await given()

    expect((await spend({ resource: 'https://other.example/mcp' })).error).toBe('invalid_target')
    expect((await spend({ client_id: 'app_made-up' })).error).toBe('invalid_client')
    expect((await spend({ resource: 'http://localhost/api' })).status).toBe(200)
  })

  it.each<Record<string, string>>([
    { code_verifier: 'made-up' },
    { redirect_uri: 'https://evil.example/back' },
    { client_id: 'grotti-android' },
  ])('is spent by a wrong try with %j', async (more) => {
    const { deps, spend } = await given()

    expect(await spend(more)).toEqual({ status: 400, error: 'invalid_grant' })
    expect(await spend()).toEqual({ status: 400, error: 'invalid_grant' })
    expect(connections(deps)).toEqual([])
  })

  it('is too old after two minutes', async () => {
    const { clock, spend } = await given()
    clock.time += 2 * MINUTE

    expect((await spend()).error).toBe('invalid_grant')
  })

  it('is worth nothing when the person has been paused', async () => {
    const { deps, olle, spend } = await given()
    deps.db.update(account).set({ paused_at: '2026-12-27' }).where(eq(account.id, olle.id)).run()

    expect((await spend()).error).toBe('invalid_grant')
  })

  it('leaves no connection behind when the app never comes for it', async () => {
    const { app, clock, deps, olle } = await given()
    expect(connections(deps)).toHaveLength(1)
    clock.time += 11 * MINUTE
    await decideOn(app, olle, asking(await register(app)))

    expect(connections(deps)).toHaveLength(1)
  })
})

describe('tokens', () => {
  it('last an hour, and are renewed for 90 days since the last time', async () => {
    const { app, clock, olle } = start()
    const first = await connectApp(app, olle)
    expect(await meWith(app, first.access_token)).toBe(200)

    clock.time += 60 * MINUTE
    expect(await meWith(app, first.access_token)).toBe(401)
    clock.time += 89 * DAY
    const second = await renewWith(app, first.client_id, first.refresh_token)
    expect(await meWith(app, second.access_token)).toBe(200)

    clock.time += 90 * DAY
    expect(await renewWith(app, first.client_id, second.refresh_token)).toEqual({
      status: 400,
      error: 'invalid_grant',
    })
  })

  it('can be renewed again when the answer was lost', async () => {
    const { app, clock, olle } = start()
    const { client_id, refresh_token } = await connectApp(app, olle)
    await renewWith(app, client_id, refresh_token)
    clock.time += 2 * DAY
    const second = await renewWith(app, client_id, refresh_token)
    expect(await meWith(app, second.access_token)).toBe(200)

    const third = await renewWith(app, client_id, second.refresh_token)
    expect(await meWith(app, third.access_token)).toBe(200)
  })

  it('are the same for two that renew at the same time, so that neither is locked out', async () => {
    const { app, clock, olle } = start()
    const { client_id, refresh_token } = await connectApp(app, olle)
    const one = await renewWith(app, client_id, refresh_token)
    const other = await renewWith(app, client_id, refresh_token)
    expect(other).toEqual(one)
    expect(await meWith(app, one.access_token)).toBe(200)
    clock.time += MINUTE / 2
    expect(await renewWith(app, client_id, refresh_token)).toEqual(one)

    clock.time += 60 * MINUTE
    const later = await renewWith(app, client_id, one.refresh_token)
    expect(await meWith(app, later.access_token)).toBe(200)
    expect(await renewWith(app, client_id, other.refresh_token)).toEqual(later)
  })

  it('end the connection when a spent one comes back after several renewals', async () => {
    const { app, deps, olle } = start()
    const { client_id, refresh_token } = await connectApp(app, olle)
    const second = await renewWith(app, client_id, refresh_token)
    await meWith(app, second.access_token)
    const third = await renewWith(app, client_id, second.refresh_token)
    expect(await meWith(app, third.access_token)).toBe(200)

    expect((await renewWith(app, client_id, refresh_token)).error).toBe('invalid_grant')
    expect(await meWith(app, third.access_token)).toBe(401)
    expect(connections(deps)).toEqual([])
  })

  it('that have run out are cleared away, but never a key', async () => {
    const { app, clock, deps, olle } = start()
    makeApp(deps, olle, { kind: 'key', name: 'Skärm', rights: ['lists:read'] })
    await connectApp(app, olle)
    clock.time += 91 * DAY
    await decideOn(app, makePerson(deps, 'Elin Ek'), asking(await register(app)))

    expect(connections(deps).map(({ kind, access_hash }) => [kind, access_hash !== null])).toEqual([
      ['key', true],
      ['app', false],
    ])
  })

  it('end the connection when a spent one comes back later', async () => {
    const { app, clock, deps, olle } = start()
    const { client_id, refresh_token } = await connectApp(app, olle)
    const { access_token } = await renewWith(app, client_id, refresh_token)
    expect(await meWith(app, access_token)).toBe(200)

    clock.time += 2 * MINUTE
    expect((await renewWith(app, client_id, refresh_token)).error).toBe('invalid_grant')
    expect(await meWith(app, access_token)).toBe(401)
    expect(connections(deps)).toEqual([])
  })

  it('are only renewed by the app that got them, while the person may be here', async () => {
    const { app, deps, olle } = start()
    const { client_id, refresh_token, access_token } = await connectApp(app, olle)

    expect((await renewWith(app, 'grotti-android', refresh_token)).error).toBe('invalid_grant')
    expect((await renewWith(app, client_id, access_token)).error).toBe('invalid_grant')
    deps.db.update(account).set({ paused_at: '2026-12-27' }).where(eq(account.id, olle.id)).run()
    expect((await renewWith(app, client_id, refresh_token)).error).toBe('invalid_grant')
    expect(await meWith(app, access_token)).toBe(401)
    deps.db.update(account).set({ paused_at: null }).where(eq(account.id, olle.id)).run()
    expect((await renewWith(app, client_id, refresh_token)).status).toBe(200)
  })

  it('can be given back, but a key cannot be ended that way', async () => {
    const { app, deps, olle } = start()
    const { access_token = '', refresh_token = '' } = await connectApp(app, olle)
    const key = makeApp(deps, olle, { kind: 'key', rights: ['lists:read'] })
    const giveBack = (token: string) =>
      app.inject({
        method: 'POST',
        url: '/oauth/revoke',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams({ token }).toString(),
      })

    expect((await giveBack('made-up')).statusCode).toBe(200)
    expect(await meWith(app, access_token)).toBe(200)
    await giveBack(refresh_token)
    await giveBack(key.token)
    expect([await meWith(app, access_token), await meWith(app, key.token)]).toEqual([401, 200])
  })

  it('tell those who see a list when the app that feeds it is gone, and when it is back', async () => {
    const { app, clock, deps, olle } = start()
    const list_id = makeList(deps, { maker: olle })
    const reach = { rights: ['lists:write' as const], list_ids: [list_id] }
    const client_id = await register(app)
    const connect = async () => {
      const code = await codeFor(app, olle, asking(client_id, { scope: 'lists:write' }), reach)
      const grant_type = 'authorization_code'

      return askForTokens(app, { grant_type, client_id, code, code_verifier: VERIFIER, redirect_uri: BACK })
    }
    const post = (url: string, payload: Record<string, string>) =>
      app.inject({
        method: 'POST',
        url,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams(payload).toString(),
      })
    const told = () => {
      const all = deps.db.select().from(change).where(eq(change.kind, 'list')).all()

      return [all.length, feedersOf(deps.db, list_id).length]
    }

    const { access_token = '' } = await connect()
    await app.inject({
      method: 'PUT',
      url: `/api/lists/${list_id}/needs`,
      headers: { authorization: `Bearer ${access_token}` },
      payload: { needs: [] },
    })
    expect(told()).toEqual([1, 1])
    await post('/oauth/revoke', { token: access_token })
    expect(told()).toEqual([2, 0])
    await connect()
    expect(told()).toEqual([3, 1])
    clock.time += 91 * DAY
    await decideOn(app, makePerson(deps, 'Elin Ek'), asking(await register(app)))
    expect(told()).toEqual([4, 0])
  })

  it('are not given for a grant that there is none of', async () => {
    const { app } = start()

    expect((await askForTokens(app, { grant_type: 'password' })).error).toBe('unsupported_grant_type')
    expect((await askForTokens(app, { grant_type: 'toString' })).error).toBe('unsupported_grant_type')
    expect((await askForTokens(app, {})).error).toBe('unsupported_grant_type')
  })
})

describe('what an app reaches', () => {
  it('ends when the one who let it in no longer sees it', async () => {
    const { app, deps, olle } = start()
    const elin = makePerson(deps, 'Elin Ek')
    const household_id = makeHousehold(deps, { runs: [elin], members: [olle] })
    const { access_token = '' } = await connectApp(app, olle, {
      rights: ['pantry:read'],
      household_ids: [household_id],
    })
    expect(connections(deps)).toHaveLength(1)
    deps.db.delete(member).where(eq(member.account_id, olle.id)).run()
    deps.db
      .insert(member)
      .values({ household_id, account_id: olle.id, role: 'member', joined_at: '2026' })
      .run()

    const [found] = (await app.inject({ url: '/api/me/apps', headers: webHeaders(olle) })).json().apps
    expect(found.households).toEqual([])
    expect(await meWith(app, access_token)).toBe(200)
  })
})

describe('Grotti on Android', () => {
  const PHONE_BACK = 'io.github.fiddur.grotti:/signed-in'
  const fromPhone = asking('grotti-android', {
    redirect_uri: PHONE_BACK,
    device_name: 'Olles telefon',
    scope: 'lists:read',
  })

  it('may do all that the person may, on every list', async () => {
    const { app, deps, olle } = start()
    const answer = asked(await read(app, olle, fromPhone))
    expect(answer.app).toEqual({ kind: 'phone', name: 'Olles telefon', address: null, described_by: null })

    const code = await codeFor(app, olle, fromPhone, { rights: [] })
    const { access_token } = await askForTokens(app, {
      grant_type: 'authorization_code',
      client_id: 'grotti-android',
      code,
      code_verifier: VERIFIER,
      redirect_uri: PHONE_BACK,
    })
    const me = await app.inject({
      url: '/api/me',
      headers: { authorization: `Bearer ${access_token}`, 'grotti-app-version': '0.3.0' },
    })

    expect(me.json().rights).toContain('account:write')
    expect(me.json().rights).not.toContain('people:act')
    expect(connections(deps)).toMatchObject([
      { kind: 'phone', name: 'Olles telefon', every_list: true, every_household: true, app_version: '0.3.0' },
    ])
  })

  it('signs in when other apps are switched off', async () => {
    const { app, deps, olle } = start()
    saveSettings(deps.db, { apps_on: false, mcp_on: false })

    expect((await read(app, olle, fromPhone)).state).toBe('ask')
  })

  it('signs in with a QR code, once', async () => {
    const { app, clock, deps, olle } = start()
    const link = (kind: 'phone' | 'locked_out') => {
      const { token, token_hash } = mintToken()
      const expires_at = new Date(clock.time + 10 * MINUTE).toISOString()
      deps.db.delete(deviceLink).where(eq(deviceLink.kind, kind)).run()
      deps.db.insert(deviceLink).values({ account_id: olle.id, kind, token_hash, expires_at }).run()

      return token
    }
    const spend = (code: string, client_id = 'grotti-android') =>
      askForTokens(app, { grant_type: 'urn:grotti:phone-link', client_id, code, device_name: 'Pixel' })
    const code = link('phone')

    expect((await spend(link('locked_out'))).error).toBe('invalid_grant')
    expect((await spend(code, await register(app))).error).toBe('invalid_grant')
    const { access_token } = await spend(code)
    expect(await meWith(app, access_token)).toBe(200)
    expect((await spend(code)).error).toBe('invalid_grant')

    const paused = link('phone')
    deps.db.update(account).set({ paused_at: '2026-12-27' }).where(eq(account.id, olle.id)).run()
    expect((await spend(paused)).error).toBe('invalid_grant')
    deps.db.update(account).set({ paused_at: null }).where(eq(account.id, olle.id)).run()

    const late = link('phone')
    clock.time += 10 * MINUTE
    expect((await spend(late)).error).toBe('invalid_grant')
    expect(connections(deps).map(({ name }) => name)).toEqual(['Pixel'])
  })
})
