import type { FastifyInstance } from 'fastify'

import { sql } from 'drizzle-orm'

import type { Deps } from '../deps.ts'

export const registerHealthRoute = (app: FastifyInstance, deps: Deps): void => {
  app.get('/api/health', { logLevel: 'warn' }, () => {
    deps.db.get(sql`select 1`)

    return { ok: true, build: deps.config.build }
  })
}
