import type { FastifyError, FastifyRequest } from 'fastify'

import { DrizzleQueryError } from 'drizzle-orm'
import Fastify from 'fastify'
import { BlockList, isIPv6 } from 'node:net'

import type { Deps } from './deps.ts'

import { challengeFor } from './gateway/address.ts'
import { refusalIn, statusOf } from './refusal.ts'
import { registerEventsRoute } from './routes/events.ts'
import { registerHealthRoute } from './routes/health.ts'
import { registerMcpRoute } from './routes/mcp.ts'
import { registerOauthRoutes } from './routes/oauth.ts'
import { registerOperationRoutes } from './routes/operations.ts'
import { registerPictureRoute } from './routes/pictures.ts'
import { registerRecipeSourceRoutes } from './routes/recipe-sources.ts'
import { registerSignInRoutes } from './routes/sign-in.ts'
import { registerWebRoutes } from './routes/web.ts'

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

const BODY_LIMIT = 4 * 1024 * 1024

const privateNetworks = () => {
  const networks = new BlockList()
  networks.addSubnet('10.0.0.0', 8)
  networks.addSubnet('127.0.0.0', 8)
  networks.addSubnet('172.16.0.0', 12)
  networks.addSubnet('192.168.0.0', 16)
  networks.addAddress('::1', 'ipv6')
  networks.addSubnet('fc00::', 7, 'ipv6')

  return networks
}

const isProxyInFront = () => {
  const networks = privateNetworks()

  return (address: string, hop: number) =>
    hop === 0 && networks.check(address, isIPv6(address) ? 'ipv6' : 'ipv4')
}

const withoutQuery = (request: FastifyRequest) => ({
  method: request.method,
  url: request.url.split('?')[0],
  remoteAddress: request.ip,
})

const withoutValues = (failure: unknown): unknown =>
  failure instanceof DrizzleQueryError
    ? new Error(`Failed query: ${failure.query}`, { cause: failure.cause })
    : failure

interface Logging {
  logger?: boolean
  stream?: { write: (line: string) => void }
}

export const buildApp = (deps: Deps, { logger = false, stream }: Logging = {}) => {
  const app = Fastify({
    logger: logger && {
      serializers: { req: withoutQuery },
      hooks: {
        logMethod([first, ...rest], method) {
          const said =
            typeof first === 'object' && first !== null && 'err' in first
              ? { ...first, err: withoutValues(first.err) }
              : withoutValues(first)
          method.apply(this, [said, ...rest])
        },
      },
      ...(stream && { stream }),
    },
    trustProxy: isProxyInFront(),
    bodyLimit: BODY_LIMIT,
  })

  app.addHook('onRequest', (_request, reply, done) => {
    void reply
      .header('content-security-policy', CONTENT_SECURITY_POLICY)
      .header('referrer-policy', 'same-origin')
      .header('x-content-type-options', 'nosniff')
    done()
  })

  const parseJson = app.getDefaultJsonParser('error', 'error')
  app.addContentTypeParser<string>('application/json', { parseAs: 'string' }, (request, body, done) => {
    if (body === '') done(null, undefined)
    else void parseJson(request, body, done)
  })

  app.setErrorHandler<FastifyError>((failure, request, reply) => {
    const refusal = refusalIn(failure)
    if (refusal !== undefined) {
      if (failure.cause !== undefined) request.log.info({ err: failure.cause }, refusal.message)
      if (refusal.error === 'not_signed_in') {
        void reply.header('www-authenticate', challengeFor(deps, request))
      }

      return reply.code(statusOf(refusal)).send(refusal)
    }

    const status = failure.statusCode ?? 500
    if (status === 413) return reply.code(status).send({ error: 'too_large' })
    if (status < 500) return reply.code(status).send({ error: 'bad_request' })

    request.log.error(failure)

    return reply.code(500).send({ error: 'failed' })
  })

  registerHealthRoute(app, deps)
  registerEventsRoute(app, deps)
  registerOperationRoutes(app, deps)
  registerMcpRoute(app, deps)
  registerSignInRoutes(app, deps)
  registerRecipeSourceRoutes(app, deps)
  registerOauthRoutes(app, deps)
  registerPictureRoute(app, deps)
  registerWebRoutes(app, deps)

  return app
}
