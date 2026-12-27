import { describe, expect, it } from 'vitest'

import { buildOpenApi, inputProperties } from '../openapi/index.ts'
import { refusals } from '../refusals.ts'
import { requestFor } from '../request.ts'
import { hasRight, meets, rights } from '../rights.ts'
import {
  areas,
  isOperation,
  notBuilt,
  operationNamed,
  operationNames,
  operations,
  pathFields,
} from './index.ts'

const KOTLIN_NAMES = [
  'Any',
  'Array',
  'Boolean',
  'Byte',
  'Char',
  'Collection',
  'Comparable',
  'Double',
  'Enum',
  'Error',
  'Exception',
  'Float',
  'Function',
  'Int',
  'Iterable',
  'List',
  'Long',
  'Map',
  'Nothing',
  'Number',
  'Pair',
  'Result',
  'Sequence',
  'Set',
  'Short',
  'String',
  'Triple',
  'Unit',
]

const KOTLIN_WORDS = [
  'as',
  'break',
  'class',
  'continue',
  'do',
  'else',
  'false',
  'for',
  'fun',
  'if',
  'in',
  'interface',
  'is',
  'null',
  'object',
  'package',
  'return',
  'super',
  'this',
  'throw',
  'true',
  'try',
  'typealias',
  'typeof',
  'val',
  'var',
  'when',
  'while',
]

const isTrue = (choices: unknown) => Array.isArray(choices) && choices.length === 1 && choices[0] === true

const openapi = buildOpenApi('0.0.0')

const everyObject = (held: unknown): Record<string, unknown>[] => {
  if (typeof held !== 'object' || held === null) return []
  const own = Array.isArray(held) ? [] : [Object.fromEntries(Object.entries(held))]

  return [...own, ...Object.values(held).flatMap(everyObject)]
}

describe('every operation', () => {
  it('has a method and a path of its own', () => {
    const routes = operationNames
      .map(operationNamed)
      .map(({ method, path }) => `${method} ${path.replaceAll(/\{\w+\}/g, '{}')}`)

    expect(routes).toEqual([...new Set(routes)])
  })

  it('has every field in its path, and needs it', () => {
    for (const name of operationNames) {
      const { path, input } = operationNamed(name)
      for (const field of pathFields(path)) {
        expect([name, field, input.shape[field]?.safeParse(undefined).success]).toEqual([name, field, false])
      }
    }
  })

  it('takes no body when it is read or deleted', () => {
    for (const name of operationNames) {
      const { method, path, input } = operationNamed(name)
      if (method === 'DELETE') expect([name, Object.keys(input.shape)]).toEqual([name, pathFields(path)])
    }
  })

  it('takes only plain fields in the address when it is read', () => {
    for (const name of operationNames.filter((one) => operationNamed(one).method === 'GET')) {
      for (const [field, type] of Object.entries(inputProperties(name))) {
        expect([name, field, ['string', 'integer', 'number', 'boolean'].some((one) => one === type)]).toEqual(
          [name, field, true],
        )
      }
    }
  })

  it('has no field that may be both left out and null, since an app cannot tell them apart', () => {
    for (const name of operationNames) {
      for (const [field, schema] of Object.entries(operationNamed(name).input.shape)) {
        const both = schema.safeParse(undefined).success && schema.safeParse(null).success

        expect([name, field, both]).toEqual([name, field, false])
      }
    }
  })

  it('stands in one area only', () => {
    expect(Object.values(areas).flatMap((held) => Object.keys(held)).length).toBe(operationNames.length)
  })

  it('is read only when its method is GET, or it is in the short list of others', () => {
    const others = operationNames.filter(
      (name) => operationNamed(name).reads !== (operationNamed(name).method === 'GET'),
    )

    expect(others).toEqual(['read_invite', 'compare_ingredients'])
  })
})

describe('the list of what is not built', () => {
  it('names each operation once, in its own area', () => {
    for (const [name, held] of Object.entries(notBuilt)) {
      const own = Object.entries(areas).find(([key]) => key === name)?.[1] ?? {}

      expect(held.filter((one) => !Object.hasOwn(own, one))).toEqual([])
      expect(new Set<string>(held).size).toBe(held.length)
    }
  })
})

describe('openapi.json', () => {
  it('names every object, so that the Android app gets a class with a good name', () => {
    const unnamed = everyObject(openapi.paths).filter(
      ({ type, properties }) => type === 'object' && properties !== undefined,
    )
    const nested = Object.values(openapi.components.schemas).flatMap((schema) =>
      everyObject(schema)
        .slice(1)
        .filter(({ type, properties }) => type === 'object' && typeof properties === 'object'),
    )

    expect([...unnamed, ...nested]).toEqual([])
  })

  it('uses no name that Kotlin has already', () => {
    expect(Object.keys(openapi.components.schemas).filter((name) => KOTLIN_NAMES.includes(name))).toEqual([])
  })

  it('names every choice, so that the Android app has one type for it', () => {
    const inside = [
      openapi.paths,
      ...Object.values(openapi.components.schemas).map((held) => everyObject(held).slice(1)),
    ]

    expect(everyObject(inside).filter((held) => 'enum' in held && !isTrue(held.enum))).toEqual([])
  })

  it('has no field that is a word of its own in Kotlin', () => {
    const fields = everyObject(openapi).flatMap(({ properties }) =>
      typeof properties === 'object' && properties !== null ? Object.keys(properties) : [],
    )

    expect(fields.filter((field) => KOTLIN_WORDS.includes(field))).toEqual([])
  })

  it('refers only to what it holds', () => {
    const held = Object.keys(openapi.components.schemas)
    const wanted = everyObject(openapi).flatMap(({ $ref }) => (typeof $ref === 'string' ? [$ref] : []))

    expect(wanted.filter((one) => !held.includes(one.replace('#/components/schemas/', '')))).toEqual([])
  })
})

describe('a request', () => {
  it('has its fields in the path, the address or the body', () => {
    expect(requestFor('get_list', { list_id: 'a-1' })).toEqual({
      method: 'GET',
      url: '/api/lists/a-1',
      body: undefined,
    })
    expect(requestFor('suggest_things', { list_id: 'a-1', q: 'gul lök' })).toEqual({
      method: 'GET',
      url: '/api/lists/a-1/suggestions?q=gul%20l%C3%B6k',
      body: undefined,
    })
    expect(requestFor('update_list', { list_id: 'a-1', name: 'Helgen' })).toEqual({
      method: 'PATCH',
      url: '/api/lists/a-1',
      body: '{"name":"Helgen"}',
    })
  })

  it('has no body when there is nothing to say', () => {
    expect(requestFor('leave_list', { list_id: 'a-1' }).body).toBeUndefined()
  })
})

describe('rights', () => {
  it('to write give the rights to read and add', () => {
    expect(rights.filter((right) => hasRight(['lists:write'], right))).toEqual([
      'lists:read',
      'lists:add',
      'lists:write',
    ])
    expect(rights.filter((right) => hasRight(['pantry:write'], right))).toEqual([
      'pantry:read',
      'pantry:write',
    ])
    expect(rights.filter((right) => hasRight(['lists:add'], right))).toEqual(['lists:add'])
  })

  it('are all needed, or one of them', () => {
    expect(meets({ all: ['lists:write', 'pantry:write'] }, ['lists:write'])).toBe(false)
    expect(meets({ all: ['lists:write', 'pantry:write'] }, ['lists:write', 'pantry:write'])).toBe(true)
    expect(meets({ one_of: ['lists:read', 'pantry:read'] }, ['pantry:write'])).toBe(true)
    expect(meets({ one_of: ['lists:read', 'pantry:read'] }, ['recipes:read'])).toBe(false)
    expect(meets('nothing', [])).toBe(true)
  })
})

it('knows the names of the operations', () => {
  expect(isOperation('get_me')).toBe(true)
  expect(isOperation('toString')).toBe(false)
  expect(Object.keys(operations).length).toBe(operationNames.length)
  expect(Object.values(refusals).every((status) => status >= 400)).toBe(true)
})
