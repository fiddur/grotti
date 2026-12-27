import type { FastifyError, FastifyRequest } from 'fastify'

import Fastify from 'fastify'

import type { Deps } from './deps.ts'

import { registerVersionRoutes } from './routes/versions.ts'
import { registerWebRoutes } from './routes/web.ts'

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

const PRIVATE_NETWORKS = ['loopback', 'linklocal', 'uniquelocal']

const withoutQuery = (request: FastifyRequest) => ({
  method: request.method,
  url: request.url.split('?')[0],
  remoteAddress: request.ip,
})

export const buildApp = (deps: Deps, { logger = false }: { logger?: boolean } = {}) => {
  const app = Fastify({
    logger: logger && { serializers: { req: withoutQuery } },
    trustProxy: PRIVATE_NETWORKS,
  })

  app.addHook('onRequest', (_request, reply, done) => {
    void reply
      .header('content-security-policy', CONTENT_SECURITY_POLICY)
      .header('referrer-policy', 'same-origin')
      .header('x-content-type-options', 'nosniff')
    done()
  })

  app.setErrorHandler<FastifyError>((failure, request, reply) => {
    const status = failure.statusCode ?? 500
    if (status < 500) return reply.code(status).send({ error: 'bad_request' })

    request.log.error(failure)

    return reply.code(500).send({ error: 'failed' })
  })

  registerVersionRoutes(app, deps)
  registerWebRoutes(app, deps)

  return app
}
