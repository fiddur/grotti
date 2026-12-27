import type { FastifyInstance } from 'fastify'

import { buildOpenApi, inputProperties } from '@grotti/shared/openapi'
import { isBuilt, operationNamed, operationNames, pathFields } from '@grotti/shared/operations'

import type { Deps } from '../deps.ts'

import { dispatch } from '../gateway/dispatch.ts'
import { callOf, refuseOldApp } from '../gateway/request.ts'
import { refused } from '../refusal.ts'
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
  if (type === 'array') return [value].flat()
  if (typeof value !== 'string') return value
  if (type === 'boolean') return value === 'true' ? true : value === 'false' ? false : value
  if (type === 'integer' || type === 'number') return value.trim() === '' ? value : Number(value)

  return value
}

export const registerOperationRoutes = (app: FastifyInstance, deps: Deps): void => {
  const openapi = buildOpenApi(version, operationNames.filter(isBuilt))

  app.get('/api/openapi.json', () => openapi)

  for (const name of operationNames) {
    const { method, path, needs } = operationNamed(name)
    const properties = inputProperties(name)
    const inPath = pathFields(path)

    app.route({
      method,
      url: path.replaceAll(/\{(\w+)\}/g, ':$1'),
      handler: async (request, reply) => {
        if (needs !== 'nothing') refuseOldApp(request)

        const params = fieldsOf(request.params)
        const sent =
          method === 'GET'
            ? Object.fromEntries(
                Object.entries(fieldsOf(request.query)).map(([field, value]) => [
                  field,
                  typed(value, properties[field]),
                ]),
              )
            : fieldsOf(request.body)
        const input = { ...sent, ...Object.fromEntries(inPath.map((field) => [field, params[field]])) }
        void reply.header('cache-control', 'no-store')

        return dispatch(callOf(deps, request), name, input)
      },
    })
  }
}
