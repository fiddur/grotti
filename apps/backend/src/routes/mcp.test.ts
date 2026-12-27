import type { OAuthClientProvider, StoredOAuthTokens } from '@modelcontextprotocol/client'

import { rights } from '@grotti/shared'
import { isBuilt, operationNamed, operationNames, pathFields } from '@grotti/shared/operations'
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client'
import { afterEach, describe, expect, it } from 'vitest'

import type { Deps } from '../deps.ts'
import type { Someone } from '../testing/people.ts'

import { buildApp } from '../app.ts'
import { connection } from '../db/schema.ts'
import { connectedApps } from '../services/apps.ts'
import { saveSettings } from '../services/settings.ts'
import { webHeaders } from '../testing/connecting.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makeList, makePerson } from '../testing/people.ts'

const open: { close: () => Promise<unknown> }[] = []

afterEach(async () => {
  await Promise.all(open.splice(0).map((one) => one.close()))
})

const serve = async (deps: Deps) => {
  const app = buildApp(deps)
  open.push(app)

  return { app, address: await app.listen({ port: 0, host: '127.0.0.1' }) }
}

const steady = (answer: unknown): unknown =>
  JSON.parse(JSON.stringify(answer, (key, value: unknown) => (key === 'last_used_at' ? null : value)))

const textIn = ({ content }: Awaited<ReturnType<Client['callTool']>>) => {
  const [first] = content

  return JSON.parse(first?.type === 'text' ? first.text : '{}')
}

const assistant = (clientMetadataUrl?: string) => {
  const held: {
    client?: Awaited<ReturnType<OAuthClientProvider['clientInformation']>>
    tokens?: StoredOAuthTokens
    verifier: string
    sent_to?: URL
  } = { verifier: '' }
  const redirectUrl = 'http://localhost:4711/callback'
  const provider: OAuthClientProvider = {
    redirectUrl,
    clientMetadataUrl,
    clientMetadata: {
      client_name: 'Claude',
      redirect_uris: [redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_method: 'none',
    },
    state: () => 'a state',
    clientInformation: () => held.client,
    saveClientInformation: (client) => {
      held.client = client
    },
    tokens: () => held.tokens,
    saveTokens: (tokens) => {
      held.tokens = tokens
    },
    redirectToAuthorization: (address) => {
      held.sent_to = address
    },
    saveCodeVerifier: (verifier) => {
      held.verifier = verifier
    },
    codeVerifier: () => held.verifier,
  }

  return { held, provider }
}

const connectThroughTheWholeFlow = async (
  deps: Deps,
  olle: Someone,
  { modern, described }: { modern: boolean; described?: string },
) => {
  const { app, address } = await serve(deps)
  const { held, provider } = assistant(described)
  const newClient = () =>
    new Client(
      { name: 'Claude', version: '1.0.0' },
      modern ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
    )
  const transport = new StreamableHTTPClientTransport(new URL('/mcp', address), { authProvider: provider })
  await expect(newClient().connect(transport)).rejects.toThrow(UnauthorizedError)

  const approval = await fetch(held.sent_to ?? '', { redirect: 'manual' })
  const query = new URL(approval.headers.get('location') ?? '', address).search.slice(1)
  const list_id = makeList(deps, { maker: olle })
  const decision = await app.inject({
    method: 'POST',
    url: '/oauth/decision',
    headers: { ...webHeaders(olle), host: new URL(address).host },
    payload: {
      query,
      reach: {
        rights: ['lists:write'],
        every_list: false,
        list_ids: [list_id],
        every_household: false,
        household_ids: [],
      },
    },
  })
  await transport.finishAuth(new URL(decision.json<{ url: string }>().url).searchParams)

  const client = newClient()
  open.push(client)
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', address), { authProvider: provider }),
  )

  return { client, held }
}

describe('an assistant', () => {
  it.each([
    { version: '2025-11-25', modern: false },
    { version: '2026-07-28', modern: true },
  ])('connects by itself with $version', async ({ version, modern }) => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle Ek')
    const { client } = await connectThroughTheWholeFlow(deps, olle, { modern })

    expect(client.getNegotiatedProtocolVersion()).toBe(version)
    expect(textIn(await client.callTool({ name: 'get_me', arguments: {} }))).toMatchObject({
      name: 'Olle Ek',
      app: 'Claude',
      rights: ['lists:read', 'lists:add', 'lists:write'],
    })
    expect((await client.listTools()).tools.map(({ name }) => name)).not.toContain('list_connected_apps')
    expect(deps.db.select().from(connection).all()).toMatchObject([
      { kind: 'assistant', name: 'Claude', every_list: false, every_household: false },
    ])
  })

  it('can say who it is with an address instead of registering', async () => {
    const described = 'https://assistant.example/client.json'
    const deps = testDeps(
      {},
      {
        ask_outside: async () => ({
          status: 200,
          body: JSON.stringify({
            client_id: described,
            client_name: 'Assistant',
            redirect_uris: ['http://localhost/callback'],
          }),
        }),
      },
    )
    const { held } = await connectThroughTheWholeFlow(deps, makePerson(deps, 'Olle Ek'), {
      modern: true,
      described,
    })

    expect(held.client?.client_id).toBe(described)
    expect(deps.db.select().from(connection).all()).toMatchObject([
      { name: 'Assistant', address: 'assistant.example' },
    ])
  })

  it('renews its tokens by itself', async () => {
    const deps = testDeps()
    const { client, held } = await connectThroughTheWholeFlow(deps, makePerson(deps, 'Olle Ek'), {
      modern: true,
    })
    const before = held.tokens?.access_token
    deps.db.update(connection).set({ access_expires_at: '2026-01-01' }).run()

    expect((await client.callTool({ name: 'get_me', arguments: {} })).isError).not.toBe(true)
    expect(held.tokens?.access_token).not.toBe(before)
  })

  it('stops at once when the person disconnects it, and only works on MCP until then', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle Ek')
    const { client, held } = await connectThroughTheWholeFlow(deps, olle, { modern: true })
    const app = buildApp(deps)
    const [found] = connectedApps(deps.db, olle.viewer())
    const by_rest = await app.inject({
      url: '/api/me',
      headers: { authorization: `Bearer ${held.tokens?.access_token}` },
    })
    expect(by_rest.statusCode).toBe(401)
    expect((await client.callTool({ name: 'get_me', arguments: {} })).isError).not.toBe(true)

    const url = `/api/me/apps/${found?.id}`
    expect((await app.inject({ method: 'DELETE', url, headers: webHeaders(olle) })).statusCode).toBe(200)
    await expect(client.callTool({ name: 'get_me', arguments: {} })).rejects.toThrow()
  })

  it('finds nothing where MCP is switched off', async () => {
    const deps = testDeps()
    saveSettings(deps.db, { mcp_on: false })
    const app = buildApp(deps)
    const { token } = makeApp(deps, makePerson(deps, 'Olle Ek'), {
      kind: 'assistant',
      rights: ['lists:read'],
    })
    const answers = await Promise.all([
      app.inject({ method: 'POST', url: '/mcp', headers: { authorization: `Bearer ${token}` }, payload: {} }),
      app.inject('/.well-known/oauth-protected-resource/mcp'),
    ])

    expect(answers.map(({ statusCode }) => statusCode)).toEqual([404, 404])
  })
})

describe('MCP and REST', () => {
  it('offer the same operations, which refuse the same and answer the same when they only read', async () => {
    const deps = testDeps()
    const { app, address } = await serve(deps)
    const phone = makeApp(deps, makePerson(deps, 'Elin Ek', 'superadmin'), {
      kind: 'phone',
      rights: [...rights],
      lists: 'every',
      households: 'every',
    })
    const headers = { authorization: `Bearer ${phone.token}` }
    const client = new Client({ name: 'test', version: '1.0.0' })
    open.push(client)
    await client.connect(
      new StreamableHTTPClientTransport(new URL('/mcp', address), { requestInit: { headers } }),
    )
    const { tools } = await client.listTools()
    expect(tools.map(({ name }) => name).toSorted()).toEqual(operationNames.filter(isBuilt).toSorted())

    for (const name of operationNames) {
      const { method, path } = operationNamed(name)
      const fields = pathFields(path)
      const url = fields.reduce<string>((so_far, field) => so_far.replace(`{${field}}`, 'some-id'), path)
      const by_rest = await app.inject({ method, url, headers })
      const by_mcp = await client.callTool({
        name,
        arguments: Object.fromEntries(fields.map((field) => [field, 'some-id'])),
      })

      expect([name, by_mcp.isError ?? false, textIn(by_mcp).error]).toEqual([
        name,
        by_rest.statusCode >= 400,
        by_rest.json().error,
      ])
      if (operationNamed(name).reads) expect(steady(textIn(by_mcp))).toEqual(steady(by_rest.json()))
    }
  })
})
