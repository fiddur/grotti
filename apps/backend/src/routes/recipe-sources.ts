import type { FastifyInstance } from 'fastify'

import type { Deps } from '../deps.ts'

import { limitSignIns } from '../gateway/limits.ts'
import { callOf } from '../gateway/request.ts'
import { BACK_PATH, finishConnecting } from '../services/recipe-sources.ts'

export const registerRecipeSourceRoutes = (app: FastifyInstance, deps: Deps): void => {
  app.get(BACK_PATH, async (request, reply) => {
    void reply.header('cache-control', 'no-store')
    limitSignIns(deps, request)
    const { viewer } = callOf(deps, request)
    const { answer, failure } = await finishConnecting(
      deps,
      {
        answer: new URL(request.url, 'http://localhost').searchParams,
        signed_in_id: viewer?.connection === null ? viewer.account.id : null,
      },
      deps.now(),
    )
    if (failure !== undefined) request.log.info({ err: failure }, 'could not connect a Byggvir')

    return reply.redirect(`/account?byggvir=${answer}`)
  })
}
