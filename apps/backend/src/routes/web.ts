import type { FastifyInstance, FastifyRequest } from 'fastify'

import fastifyStatic from '@fastify/static'
import { isPage } from '@grotti/shared'
import { existsSync } from 'node:fs'
import path from 'node:path'

import type { Deps } from '../deps.ts'

import { androidAppOf } from '../services/android-app.ts'

const wantsPage = (request: FastifyRequest): boolean =>
  (request.method === 'GET' || request.method === 'HEAD') && isPage(request.url.split('?')[0] ?? '')

const resumedFrom = ({ method, headers }: FastifyRequest, etag: string): number | undefined => {
  if (method !== 'GET' || (headers['if-range'] ?? etag) !== etag) return undefined
  const from = /^bytes=(\d+)-$/.exec(headers.range ?? '')?.[1]

  return from === undefined ? undefined : Number(from)
}

export const registerWebRoutes = (app: FastifyInstance, deps: Deps): void => {
  const { config } = deps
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

  if (deps.android_app !== null) {
    app.get('/app/grotti.apk', (request, reply) => {
      const carried = androidAppOf(deps)
      if (carried === null) return reply.code(404).send({ error: 'not_found' })

      const { about, content } = carried
      const etag = `"${about.sha256}"`
      void reply
        .type('application/vnd.android.package-archive')
        .headers({ 'cache-control': 'no-cache', 'accept-ranges': 'bytes', etag })

      const from = resumedFrom(request, etag)
      if (from === undefined) return reply.send(content)
      if (from >= content.length) {
        return reply.code(416).header('content-range', `bytes */${content.length}`).send()
      }

      return reply
        .code(206)
        .header('content-range', `bytes ${from}-${content.length - 1}/${content.length}`)
        .send(content.subarray(from))
    })
  }

  app.setNotFoundHandler((request, reply) => {
    if (!wantsPage(request)) return reply.code(404).send({ error: 'not_found' })
    if (!built) {
      return reply.code(503).type('text/plain').send('The web app has not been built. Run pnpm build.')
    }

    return reply.sendFile('index.html')
  })
}
