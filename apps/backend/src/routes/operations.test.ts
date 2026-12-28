import { requestFor, rights } from '@grotti/shared'
import { isBuilt, operationNamed, operationNames, pathFields } from '@grotti/shared/operations'
import { MeSchema } from '@grotti/shared/schemas'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { afterEach, describe, expect, it } from 'vitest'

import type { Deps } from '../deps.ts'
import type { Someone } from '../testing/people.ts'

import { buildApp } from '../app.ts'
import { SESSION_COOKIE } from '../gateway/request.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { inputReader } from './operations.ts'

const bearer = ({ token }: Someone) => ({ authorization: `Bearer ${token}` })

const cookie = ({ token }: Someone) => ({ cookie: `other=1; ${SESSION_COOKIE}=${token}` })

const statusAndError = async (deps: Deps, headers: Record<string, string>, url = '/api/me') => {
  const answer = await buildApp(deps).inject({ url, headers })

  return [answer.statusCode, answer.json().error]
}

describe('REST', () => {
  it('answers someone who is signed in on the web', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle Ek')
    const { method, url } = requestFor('get_me', {})
    const answer = await buildApp(deps).inject({ method: 'GET', url, headers: cookie(olle) })

    expect(method).toBe('GET')
    expect(MeSchema.parse(answer.json())).toMatchObject({ id: olle.id, name: 'Olle Ek', app: null })
    expect(answer.headers['cache-control']).toBe('no-store')
  })

  it('answers an app with what the app may do', async () => {
    const deps = testDeps()
    const app = makeApp(deps, makePerson(deps, 'Olle Ek'), { name: 'Byggvir', rights: ['lists:add'] })
    const answer = await buildApp(deps).inject({ url: '/api/me', headers: bearer(app) })

    expect(answer.json()).toMatchObject({
      name: 'Olle Ek',
      app: 'Byggvir',
      rights: ['lists:add'],
      email: null,
      role: null,
    })
  })

  it('refuses someone who is not signed in', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle Ek')

    expect(await statusAndError(deps, {})).toEqual([401, 'not_signed_in'])
    expect(await statusAndError(deps, { authorization: 'Bearer made-up' })).toEqual([401, 'not_signed_in'])
    expect(await statusAndError(deps, { authorization: 'Bearer made-up', ...cookie(olle) })).toEqual([
      401,
      'not_signed_in',
    ])
  })

  it('tells an app that is too old to update, but still says which version there is', async () => {
    const deps = testDeps()
    const phone = makeApp(deps, makePerson(deps, 'Olle Ek'), { kind: 'phone', rights: ['lists:write'] })
    const from = (version: string) => ({ ...bearer(phone), 'grotti-app-version': version })

    expect(await statusAndError(deps, from('0.0.9'))).toEqual([426, 'app_too_old'])
    expect(await statusAndError(deps, from('0.1.0'))).toEqual([200, undefined])
    expect(await statusAndError(deps, from('0.0.9'), '/api/version')).toEqual([200, undefined])
  })

  it('does not let another site write with the person’s cookie', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle Ek')
    const write = async (headers: Record<string, string>) =>
      (
        await buildApp(deps).inject({
          method: 'PATCH',
          url: '/api/me',
          headers: { ...cookie(olle), host: 'grotti.example.org', ...headers },
          payload: { name: 'Olof' },
        })
      ).statusCode

    expect(await write({ 'sec-fetch-site': 'cross-site' })).toBe(401)
    expect(await write({ 'sec-fetch-site': 'same-site' })).toBe(401)
    expect(await write({ 'sec-fetch-site': 'same-origin' })).toBe(200)
    expect(await write({ origin: 'https://evil.example' })).toBe(401)
    expect(await write({ origin: 'null' })).toBe(401)
    expect(await write({ origin: 'https://grotti.example.org' })).toBe(200)
    expect(await write({})).toBe(200)
  })

  it('has a route for every operation, and says which are not built', async () => {
    const deps = testDeps()
    const app = buildApp(deps)
    const headers = cookie(makePerson(deps, 'Elin', 'superadmin'))

    for (const name of operationNames.filter((one) => !isBuilt(one))) {
      const { method, path } = operationNamed(name)
      const url = pathFields(path).reduce<string>(
        (so_far, field) => so_far.replace(`{${field}}`, 'some-id'),
        path,
      )
      const answer = await app.inject({ method, url, headers })

      expect([name, answer.statusCode, answer.json().error]).toEqual([name, 501, 'not_built'])
    }
  })

  it('takes a JSON request without a body', async () => {
    const deps = testDeps()
    const answer = await buildApp(deps).inject({
      method: 'POST',
      url: '/api/lists/some-list/leave',
      headers: { ...cookie(makePerson(deps, 'Olle')), 'content-type': 'application/json' },
      payload: '',
    })

    expect(answer.json().error).toBe('not_found')
  })

  it('says nothing about why the server failed', async () => {
    const deps = testDeps()
    const headers = cookie(makePerson(deps, 'Olle'))
    deps.db.$client.close()
    const answer = await buildApp(deps).inject({ url: '/api/me', headers })

    expect([answer.statusCode, answer.json()]).toEqual([500, { error: 'failed' }])
  })

  it('refuses a body that is not an object', async () => {
    const deps = testDeps()
    const answer = await buildApp(deps).inject({
      method: 'POST',
      url: '/api/lists',
      headers: { ...cookie(makePerson(deps, 'Olle')), 'content-type': 'application/json' },
      payload: '[1]',
    })

    expect([answer.statusCode, answer.json().error]).toEqual([400, 'bad_request'])
  })

  it('describes only what is built', async () => {
    const answer = await buildApp(testDeps()).inject('/api/openapi.json')

    expect(
      Object.values<Record<string, { operationId: string }>>(answer.json().paths)
        .flatMap((held) => Object.values(held))
        .map(({ operationId }) => operationId)
        .toSorted(),
    ).toEqual(operationNames.filter(isBuilt).toSorted())
  })
})

describe('the input of a request', () => {
  it('has numbers and yes or no from the address', () => {
    const read = (query: object) => inputReader('list_lists')({ params: {}, query, body: undefined })

    expect(read({ deleted: 'true', household_id: '17' })).toEqual({ deleted: true, household_id: '17' })
    expect(read({ deleted: 'false' })).toEqual({ deleted: false })
    expect(read({ deleted: 'maybe' })).toEqual({ deleted: 'maybe' })
    expect(
      inputReader('get_changes')({ params: {}, query: { after: '7', limit: '' }, body: undefined }),
    ).toEqual({ after: 7, limit: '' })
  })

  it('takes a field in the path from there only', () => {
    expect(
      inputReader('update_list')({
        params: { list_id: 'mine' },
        query: { name: 'From the address' },
        body: { list_id: 'yours', sort: 'name' },
      }),
    ).toEqual({ list_id: 'mine', sort: 'name' })
  })
})

describe('MCP', () => {
  const open: { close: () => Promise<unknown> }[] = []

  afterEach(async () => {
    await Promise.all(open.splice(0).map((one) => one.close()))
  })

  const connect = async (deps: Deps, headers: Record<string, string>) => {
    const app = buildApp(deps)
    const address = await app.listen({ port: 0, host: '127.0.0.1' })
    const client = new Client({ name: 'test', version: '1.0.0' })
    open.push(client, app)
    await client.connect(
      new StreamableHTTPClientTransport(new URL('/mcp', address), { requestInit: { headers } }),
    )

    return { app, client }
  }

  const textIn = ({ content }: Awaited<ReturnType<Client['callTool']>>) => {
    const [first] = content

    return JSON.parse(first?.type === 'text' ? first.text : '{}')
  }

  it('says the version that its build was given', async () => {
    const deps = testDeps({ GROTTI_VERSION: '0.1.57' })
    const { client } = await connect(deps, bearer(makeApp(deps, makePerson(deps, 'Olle Ek'), { rights: [] })))

    expect(client.getServerVersion()?.version).toBe('0.1.57')
  })

  it('gives the same answer as REST', async () => {
    const deps = testDeps()
    const headers = bearer(makeApp(deps, makePerson(deps, 'Olle Ek'), { rights: ['lists:write'] }))
    const { app, client } = await connect(deps, headers)

    for (const name of ['get_me', 'get_version', 'get_changelog'] as const) {
      const { url } = requestFor(name, {})
      const answer = await client.callTool({ name, arguments: {} })

      expect(answer.isError).not.toBe(true)
      expect(textIn(answer)).toEqual((await app.inject({ url, headers })).json())
    }
  })

  it('lists what is built, with its input', async () => {
    const deps = testDeps()
    const phone = makeApp(deps, makePerson(deps, 'Elin Ek', 'superadmin'), {
      kind: 'phone',
      rights: [...rights],
    })
    const { tools } = await (await connect(deps, bearer(phone))).client.listTools()

    expect(tools.map(({ name }) => name).toSorted()).toEqual(operationNames.filter(isBuilt).toSorted())
    expect(tools.find(({ name }) => name === 'get_me')).toMatchObject({
      inputSchema: { type: 'object' },
      annotations: { readOnlyHint: true, destructiveHint: false },
    })
  })

  it('refuses as REST does', async () => {
    const deps = testDeps()
    const app = makeApp(deps, makePerson(deps, 'Olle Ek'), { rights: ['pantry:read'] })
    const { client } = await connect(deps, bearer(app))
    const call = async (name: string) => {
      const answer = await client.callTool({ name, arguments: {} })

      return [answer.isError, textIn(answer).error]
    }

    expect(await call('list_lists')).toEqual([true, 'not_allowed'])
    expect(await call('get_pantry')).toEqual([true, 'bad_request'])
    expect(await call('made_up')).toEqual([true, 'not_found'])
  })

  it('needs a token of its own, not the cookie of the web app', async () => {
    const deps = testDeps()
    const answer = await buildApp(deps).inject({
      method: 'POST',
      url: '/mcp',
      headers: cookie(makePerson(deps, 'Olle Ek')),
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    })

    expect([answer.statusCode, answer.headers['www-authenticate']]).toEqual([
      401,
      'Bearer resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
    ])
  })
})
