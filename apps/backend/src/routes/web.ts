import type { FastifyInstance, FastifyRequest } from 'fastify'

import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import path from 'node:path'

import type { Deps } from '../deps.ts'

const NOT_PAGES = /^\/(api|assets|mcp|oauth|\.well-known)(\/|$)|\.[^/]+$/

const wantsPage = (request: FastifyRequest): boolean =>
  (request.method === 'GET' || request.method === 'HEAD') && !NOT_PAGES.test(request.url.split('?')[0] ?? '')

export const registerWebRoutes = (app: FastifyInstance, { config, android_app }: Deps): void => {
  const built = existsSync(path.join(config.web_dist, 'index.html'))

  void app.register(fastifyStatic, {
    root: config.web_dist,
    serve: built,
    cacheControl: false,
    setHeaders: (reply, file) => {
      void reply.header(
        'cache-control',
        file.startsWith(path.join(config.web_dist, 'assets'))
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      )
    },
  })

  if (android_app !== null) {
    app.get('/app/grotti.apk', (_request, reply) =>
      reply
        .type('application/vnd.android.package-archive')
        .sendFile(path.basename(config.apk_file), path.dirname(config.apk_file)),
    )
  }

  app.setNotFoundHandler((request, reply) => {
    if (!wantsPage(request)) return reply.code(404).send({ error: 'not_found' })
    if (!built) {
      return reply.code(503).type('text/plain').send('The web app has not been built. Run pnpm build.')
    }

    return reply.sendFile('index.html')
  })
}
