import type { FastifyInstance } from 'fastify'

import { sql } from 'drizzle-orm'

import type { Deps } from '../deps.ts'

import { getChangelog, getVersion } from '../services/versions.ts'

export const registerVersionRoutes = (app: FastifyInstance, deps: Deps): void => {
  app.get('/api/health', { logLevel: 'warn' }, () => {
    deps.db.get(sql`select 1`)

    return { ok: true, build: deps.config.build }
  })

  app.get('/api/version', () => getVersion(deps))

  app.get('/api/changelog', () => getChangelog())
}
