import type { InputOf, OperationName } from './operations/index.ts'

import { routes } from './generated/routes.ts'

export interface OperationRequest {
  method: string
  url: string
  body: string | undefined
}

type Fields = readonly (readonly [string, unknown])[]

const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

const queryOf = (fields: Fields): string => {
  const pairs = fields.flatMap(([field, value]) =>
    value === undefined ? [] : [`${field}=${encodeURIComponent(textOf(value))}`],
  )

  return pairs.length === 0 ? '' : `?${pairs.join('&')}`
}

export const requestWith = (name: OperationName, input: object): OperationRequest => {
  const [method, path]: readonly [string, string] = routes[name]
  const fields: Fields = Object.entries(input)
  const inPath = (field: string) => path.includes(`{${field}}`)
  const url = path.replaceAll(/\{(\w+)\}/g, (_, field: string) =>
    encodeURIComponent(textOf(fields.find(([key]) => key === field)?.[1])),
  )
  const rest = fields.filter(([field]) => !inPath(field))

  return method === 'GET'
    ? { method, url: `${url}${queryOf(rest)}`, body: undefined }
    : { method, url, body: rest.length === 0 ? undefined : JSON.stringify(Object.fromEntries(rest)) }
}

export const requestFor = <Name extends OperationName>(name: Name, input: InputOf<Name>): OperationRequest =>
  requestWith(name, input)
