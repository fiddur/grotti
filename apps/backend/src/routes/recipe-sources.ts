import type { FastifyInstance } from 'fastify'

import type { Deps } from '../deps.ts'

import { limitSignIns } from '../gateway/limits.ts'
import { callOf } from '../gateway/request.ts'
import { BACK_PATH, finishConnecting, isFinishedInApp } from '../services/recipe-sources.ts'

export const registerRecipeSourceRoutes = (app: FastifyInstance, deps: Deps): void => {
  app.get(BACK_PATH, async (request, reply) => {
    void reply.header('cache-control', 'no-store')
    limitSignIns(deps, request)
    const { searchParams } = new URL(request.url, 'http://localhost')
    const state = searchParams.get('state') ?? ''
    const { viewer } = callOf(deps, request)
    if (isFinishedInApp(deps, state, viewer !== null, deps.now())) {
      return reply.redirect(`/app/byggvir#${searchParams.toString()}`)
    }

    const { answer, failure } = await finishConnecting(
      deps,
      {
        state,
        code: searchParams.get('code') ?? undefined,
        iss: searchParams.get('iss') ?? undefined,
        error: searchParams.get('error') ?? undefined,
      },
      viewer?.connection === null ? viewer.account.id : null,
      deps.now(),
    )
    if (failure !== undefined) request.log.info({ err: failure }, 'could not connect a Byggvir')

    return reply.redirect(`/account?byggvir=${answer}`)
  })
}
