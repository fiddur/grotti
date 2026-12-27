import { z } from 'zod'

import type { Operation, OperationName } from '../operations/index.ts'

import { areas, operationNamed, operationNames, pathFields } from '../operations/index.ts'
import { refusals } from '../refusals.ts'
import { StreamHelloSchema, StreamHereSchema, StreamSeenSchema } from '../schemas/lists.ts'
import { RefusalSchema } from '../schemas/refusals.ts'

type Json = { [key: string]: unknown }

const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const SAFE = [Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]

const tidy = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(tidy)
  if (!isJson(value)) return value

  return Object.fromEntries(
    Object.entries(value).flatMap(([key, held]) => {
      if (key === 'additionalProperties' && held === false) return []
      if ((key === 'minimum' || key === 'maximum') && SAFE.some((edge) => edge === held)) return []
      if (key === 'pattern' && value.format === 'date-time') return []
      if (key === '$ref' && typeof held === 'string') {
        return [[key, held.replace('#/definitions/', '#/components/schemas/')]]
      }

      return [[key, tidy(held)]]
    }),
  )
}

export const jsonOf = (schema: z.ZodType, io: 'input' | 'output'): { schema: Json; named: Json } => {
  const { definitions, ...own } = z.toJSONSchema(schema, { target: 'openapi-3.0', io })
  const tidied = tidy(own)
  const named = tidy(definitions ?? {})

  return { schema: isJson(tidied) ? tidied : {}, named: isJson(named) ? named : {} }
}

const words = (name: string) =>
  name
    .split('_')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join('')

export const inputName = (name: string): string => `${words(name)}Input`

const areaOf = (name: string): string =>
  Object.entries(areas).find(([, held]) => Object.hasOwn(held, name))?.[0] ?? 'other'

const rightsOf = ({ needs }: Operation): string => {
  if (needs === 'nothing') return 'Needs no sign-in.'
  if (needs === 'sign_in') return 'Needs a sign-in, but no right of its own.'

  return 'all' in needs
    ? `Needs the right ${needs.all.join(' and ')}.`
    : `Needs one of the rights ${needs.one_of.join(', ')}.`
}

const described = (schema: unknown): { schema: unknown; description?: string } => {
  if (!isJson(schema) || typeof schema.description !== 'string') return { schema }
  const { description, ...rest } = schema

  return { schema: rest, description }
}

const inputOf = (name: OperationName, { method, path, input }: Operation) => {
  const { schema, named } = jsonOf(input, 'input')
  const properties = isJson(schema.properties) ? schema.properties : {}
  const required = Array.isArray(schema.required) ? schema.required : []
  const inPath = pathFields(path)
  const inQuery = method === 'GET' ? Object.keys(properties).filter((field) => !inPath.includes(field)) : []
  const inBody = Object.keys(properties).filter(
    (field) => !inPath.includes(field) && !inQuery.includes(field),
  )
  const requiredInBody = inBody.filter((field) => required.includes(field))

  const parameters = [
    ...inPath.map((field) => ({ name: field, in: 'path', required: true, ...described(properties[field]) })),
    ...inQuery.map((field) => ({
      name: field,
      in: 'query',
      required: required.includes(field),
      ...described(properties[field]),
    })),
  ]
  const body: Json | undefined =
    inBody.length === 0
      ? undefined
      : {
          type: 'object',
          properties: Object.fromEntries(inBody.map((field) => [field, properties[field]])),
          ...(requiredInBody.length === 0 ? {} : { required: requiredInBody }),
        }

  return { parameters, body, named: body === undefined ? named : { ...named, [inputName(name)]: body } }
}

const json = (schema: unknown) => ({ 'application/json': { schema } })

const operationJson = (name: OperationName): { path: string; method: string; json: Json; named: Json } => {
  const operation = operationNamed(name)
  const { parameters, body, named } = inputOf(name, operation)
  const output = jsonOf(operation.output, 'output')
  const refusal = jsonOf(RefusalSchema, 'output')

  return {
    path: operation.path,
    method: operation.method.toLowerCase(),
    json: {
      operationId: name,
      tags: [areaOf(name)],
      summary: operation.about.split('. ')[0]?.replace(/\.$/, ''),
      description: `${operation.about}\n\n${rightsOf(operation)}`,
      ...(operation.needs === 'nothing' ? { security: [] } : {}),
      ...(parameters.length === 0 ? {} : { parameters }),
      ...(body === undefined
        ? {}
        : {
            requestBody: {
              required: Array.isArray(body.required),
              content: json({ $ref: `#/components/schemas/${inputName(name)}` }),
            },
          }),
      responses: {
        200: { description: 'Done', content: json(output.schema) },
        default: { description: 'Not done', content: json(refusal.schema) },
      },
    },
    named: { ...refusal.named, ...named, ...output.named },
  }
}

const streamed = () =>
  Object.assign(
    {},
    ...[StreamHelloSchema, StreamSeenSchema, StreamHereSchema].map(
      (schema) => jsonOf(schema, 'output').named,
    ),
  )

const sorted = (held: Json): Json =>
  Object.fromEntries(Object.entries(held).toSorted(([one], [other]) => (one < other ? -1 : 1)))

export const buildOpenApi = (version: string, names: readonly OperationName[] = operationNames) => {
  const built = names.map(operationJson)
  const paths = built.reduce<Record<string, Json>>(
    (so_far, one) => ({ ...so_far, [one.path]: { ...so_far[one.path], [one.method]: one.json } }),
    {},
  )

  return {
    openapi: '3.0.3',
    info: {
      title: 'Grotti',
      version,
      description: [
        'Shared shopping lists and a household pantry. Every operation is also an MCP tool with the same name, input and answer, at /mcp.',
        `When something is not done, the answer has a status and an error: ${Object.entries(refusals)
          .map(([code, status]) => `${status} ${code}`)
          .join(', ')}. What the caller may not see gives not_found, as if it did not exist.`,
        'Times are in UTC. Fields that this document does not mention may be added, so ignore those you do not know.',
      ].join('\n\n'),
      license: { name: 'AGPL-3.0-or-later', url: 'https://www.gnu.org/licenses/agpl-3.0.html' },
    },
    servers: [{ url: '/' }],
    security: [{ token: [] }],
    paths,
    components: {
      securitySchemes: { token: { type: 'http', scheme: 'bearer' } },
      schemas: sorted(Object.assign(streamed(), ...built.map(({ named }) => named))),
    },
  }
}

export const inputProperties = (name: OperationName): Record<string, unknown> => {
  const { schema } = jsonOf(operationNamed(name).input, 'input')
  const properties = isJson(schema.properties) ? schema.properties : {}

  return Object.fromEntries(
    Object.entries(properties).map(([field, property]) => [
      field,
      isJson(property) ? property.type : undefined,
    ]),
  )
}

export interface ToolSchema {
  type: 'object'
  [key: string]: unknown
}

export const toolSchema = (name: OperationName): ToolSchema => {
  const { $schema: _, ...schema } = z.toJSONSchema(operationNamed(name).input, { io: 'input' })

  return { ...schema, type: 'object' }
}
