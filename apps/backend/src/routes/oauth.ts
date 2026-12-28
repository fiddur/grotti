import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

import { ConnectDecisionSchema } from '@grotti/shared/schemas'

import type { Deps } from '../deps.ts'

import { addressOf } from '../gateway/address.ts'
import { callOf } from '../gateway/request.ts'
import { refused } from '../refusal.ts'
import { networkOf } from '../services/attempts.ts'
import { registerClient } from '../services/oauth-clients.ts'
import {
  decide,
  giveTokens,
  mcpOf,
  readRequest,
  resourceMetadata,
  revokeToken,
  serverMetadata,
} from '../services/oauth.ts'
import { settingsOf } from '../services/settings.ts'

const NEW_APPS_AN_HOUR = 60

const queryOf = (request: FastifyRequest): string => request.url.split('?').slice(1).join('?')

const formOf = (body: unknown): Record<string, string | undefined> =>
  Object.fromEntries(
    Object.entries(typeof body === 'object' && body !== null ? body : {}).filter(
      (field): field is [string, string] => typeof field[1] === 'string',
    ),
  )

const openToAll = (reply: FastifyReply): FastifyReply =>
  reply
    .header('access-control-allow-origin', '*')
    .header('cache-control', 'no-store')
    .header('pragma', 'no-cache')

const oauthRoutes = (app: FastifyInstance, deps: Deps): void => {
  const { db, attempts } = deps

  app.addContentTypeParser<string>(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 20_000 },
    (_request, body, done) => done(null, Object.fromEntries(new URLSearchParams(body))),
  )

  for (const path of ['/mcp', '']) {
    app.get(`/.well-known/oauth-protected-resource${path}`, (request, reply) => {
      const address = addressOf(deps, request)
      if (path === '/mcp' && !settingsOf(db).mcp_on) throw refused('not_found')

      return openToAll(reply).send(resourceMetadata(address, path === '/mcp' ? mcpOf(address) : address))
    })
    app.get(`/.well-known/oauth-authorization-server${path}`, (request, reply) =>
      openToAll(reply).send(serverMetadata(addressOf(deps, request))),
    )
  }

  for (const path of ['/oauth/register', '/oauth/token', '/oauth/revoke']) {
    app.options(path, (_request, reply) =>
      openToAll(reply).header('access-control-allow-headers', 'content-type').code(204).send(),
    )
  }

  app.post('/oauth/register', { bodyLimit: 20_000 }, (request, reply) => {
    openToAll(reply)
    if (attempts.add(`register ${networkOf(request.ip)}`, 60) > NEW_APPS_AN_HOUR) throw refused('too_many')

    const client = registerClient(deps, request.body)
    if ('error' in client) return reply.code(400).send(client)

    return reply.code(201).send({
      client_id: client.id,
      client_name: client.name,
      redirect_uris: client.redirect_uris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    })
  })

  app.get('/oauth/authorize', (request, reply) =>
    reply.header('cache-control', 'no-store').redirect(`/connect?${queryOf(request)}`),
  )

  app.get('/oauth/request', (request, reply) => {
    void reply.header('cache-control', 'no-store')

    return readRequest(deps, addressOf(deps, request), callOf(deps, request).viewer, queryOf(request))
  })

  app.post('/oauth/decision', (request, reply) => {
    void reply.header('cache-control', 'no-store')
    const { viewer } = callOf(deps, request)
    if (viewer === null) throw refused('not_signed_in')
    const { data } = ConnectDecisionSchema.safeParse(request.body)
    if (data === undefined) throw refused('bad_request')

    return decide(deps, addressOf(deps, request), viewer, data)
  })

  app.post('/oauth/token', (request, reply) => {
    const answer = giveTokens(deps, addressOf(deps, request), formOf(request.body))

    return openToAll(reply)
      .code('error' in answer ? 400 : 200)
      .send(answer)
  })

  app.post('/oauth/revoke', (request, reply) => {
    revokeToken(deps, formOf(request.body).token ?? '')

    return openToAll(reply).send({})
  })
}

export const registerOauthRoutes = (app: FastifyInstance, deps: Deps): void => {
  void app.register((inner, _options, done) => {
    oauthRoutes(inner, deps)
    done()
  })
}
