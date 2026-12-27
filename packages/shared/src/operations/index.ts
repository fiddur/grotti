import type { z } from 'zod'

import type { Operation } from './define.ts'

import { comments } from './comments.ts'
import { households } from './households.ts'
import { ica } from './ica.ts'
import { invites } from './invites.ts'
import { items } from './items.ts'
import { lists } from './lists.ts'
import { me } from './me.ts'
import { pantry } from './pantry.ts'
import { recipes } from './recipes.ts'
import { server } from './server.ts'
import { versions } from './versions.ts'

export { area, type Operation } from './define.ts'
export * from './not-built.ts'

export const areas = {
  me,
  households,
  invites,
  lists,
  items,
  comments,
  pantry,
  recipes,
  ica,
  server,
  versions,
}

export const operations = {
  ...me,
  ...households,
  ...invites,
  ...lists,
  ...items,
  ...comments,
  ...pantry,
  ...recipes,
  ...ica,
  ...server,
  ...versions,
}

export type Operations = typeof operations

export type OperationName = keyof Operations

export type InputOf<Name extends OperationName> = z.input<Operations[Name]['input']>

export type ReadInputOf<Name extends OperationName> = z.output<Operations[Name]['input']>

export type OutputOf<Name extends OperationName> = z.output<Operations[Name]['output']>

export const isOperation = (name: string): name is OperationName => Object.hasOwn(operations, name)

export const operationNames: readonly OperationName[] = Object.keys(operations).filter(isOperation)

export const operationNamed = (name: OperationName): Operation => operations[name]

export const pathFields = (path: string): string[] =>
  [...path.matchAll(/\{(\w+)\}/g)].flatMap(([, field]) => (field === undefined ? [] : [field]))
