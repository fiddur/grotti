import type { OperationName } from '@grotti/shared/operations'
import type { FastifyInstance } from 'fastify'

import { buildOpenApi, inputProperties } from '@grotti/shared/openapi'
import { isBuilt, operationNamed, operationNames, pathFields } from '@grotti/shared/operations'

import type { Deps } from '../deps.ts'

import { keepSession } from '../gateway/cookies.ts'
import { dispatch } from '../gateway/dispatch.ts'
import { callOf, refuseOldApp } from '../gateway/request.ts'
import { refused } from '../refusal.ts'
import { noteHere } from '../services/accounts.ts'
import { version } from '../version.ts'

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fieldsOf = (value: unknown): Fields => {
  if (value === undefined || value === null) return {}
  if (!isFields(value)) throw refused('bad_request', 'The body has to be a JSON object')

  return value
}

const typed = (value: unknown, type: unknown): unknown => {
  if (typeof value !== 'string') return value
  if (type === 'boolean') return value === 'true' ? true : value === 'false' ? false : value
  if (type === 'integer' || type === 'number') return value.trim() === '' ? value : Number(value)

  return value
}

export const inputReader = (name: OperationName) => {
  const { method, path } = operationNamed(name)
  const properties = inputProperties(name)
  const inPath = pathFields(path)

  return ({ params, query, body }: { params: unknown; query: unknown; body: unknown }): Fields => {
    const held = fieldsOf(params)
    const sent =
      method === 'GET'
        ? Object.fromEntries(
            Object.entries(fieldsOf(query)).map(([field, value]) => [field, typed(value, properties[field])]),
          )
        : fieldsOf(body)

    return { ...sent, ...Object.fromEntries(inPath.map((field) => [field, held[field]])) }
  }
}

export const registerOperationRoutes = (app: FastifyInstance, deps: Deps): void => {
  const openapi = buildOpenApi(version, operationNames.filter(isBuilt))

  app.get('/api/openapi.json', () => openapi)

  for (const name of operationNames) {
    const { method, path, needs } = operationNamed(name)
    const read = inputReader(name)

    app.route({
      method,
      url: path.replaceAll(/\{(\w+)\}/g, ':$1'),
      handler: async (request, reply) => {
        if (needs !== 'nothing') refuseOldApp(request)
        void reply.header('cache-control', 'no-store')

        const call = callOf(deps, request)
        if (call.viewer !== null) {
          noteHere(deps.db, call.viewer.account.id, call.now)
          if (call.viewer.connection === null) keepSession(deps, request, reply, call.now)
        }

        return dispatch(call, name, read(request))
      },
    })
  }
}
