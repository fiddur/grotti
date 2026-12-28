import type { ActingFor, Needs } from '@grotti/shared'
import type { Operation } from '@grotti/shared/operations'

import { z } from 'zod'

import type { Deps } from '../deps.ts'
import type { Viewer } from './viewer.ts'

import { refused } from '../refusal.ts'

export interface Made {
  at: string
  seen: number | 'everything'
  joins_seen?: number
}

export interface Call {
  deps: Deps
  now: Date
  viewer: Viewer | null
  made: Made
  acting_for: ActingFor | null
}

export interface SignedInCall extends Call {
  viewer: Viewer
}

type Finish = () => unknown

export type Caller = Pick<Call, 'deps' | 'now' | 'viewer'>

export interface Handler {
  operation: Operation
  start: (call: Call, raw: unknown) => Finish | Promise<Finish>
}

type Shaped<Input extends z.ZodObject, Output extends z.ZodType> = Omit<Operation, 'input' | 'output'> & {
  input: Input
  output: Output
}

const read = <Schema extends z.ZodType>(schema: Schema, raw: unknown): z.output<Schema> => {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw refused('bad_request', z.prettifyError(parsed.error))

  return parsed.data
}

const signedIn = ({ viewer, ...call }: Call): SignedInCall => {
  if (viewer === null) throw refused('not_signed_in')

  return { ...call, viewer }
}

export const handleOpen = <Input extends z.ZodObject, Output extends z.ZodType>(
  operation: Shaped<Input, Output> & { needs: 'nothing'; asks_others?: never },
  run: (call: Call, input: z.output<Input>) => z.output<Output>,
): Handler => ({
  operation,
  start: (call, raw) => {
    const input = read(operation.input, raw)

    return () => operation.output.parse(run(call, input))
  },
})

export const handle = <Input extends z.ZodObject, Output extends z.ZodType>(
  operation: Shaped<Input, Output> & { needs: Exclude<Needs, 'nothing'>; asks_others?: never },
  run: (call: SignedInCall, input: z.output<Input>) => z.output<Output>,
): Handler => ({
  operation,
  start: (call, raw) => {
    const input = read(operation.input, raw)
    const known = signedIn(call)

    return () => operation.output.parse(run(known, input))
  },
})

export const handleAsking = <Input extends z.ZodObject, Output extends z.ZodType>(
  operation: Shaped<Input, Output> & { needs: Exclude<Needs, 'nothing'>; asks_others: true },
  ask: (call: SignedInCall, input: z.output<Input>) => Promise<() => z.output<Output>>,
): Handler => ({
  operation,
  start: async (call, raw) => {
    const finish = await ask(signedIn(call), read(operation.input, raw))

    return () => operation.output.parse(finish())
  },
})
