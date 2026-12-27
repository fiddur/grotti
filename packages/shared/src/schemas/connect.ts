import { z } from 'zod'

import { IdSchema } from './common.ts'
import { AppKindSchema, AppOptionsSchema, RightSchema } from './me.ts'
import { named } from './named.ts'

const IdsSchema = z.array(IdSchema).max(500)

export const ReachSchema = named(
  'Reach',
  'What an app may do, and with which lists and pantries',
  z.object({
    rights: z.array(RightSchema).max(20),
    every_list: z.boolean(),
    list_ids: IdsSchema,
    every_household: z.boolean(),
    household_ids: IdsSchema,
  }),
)

export const AskingAppSchema = named(
  'AskingApp',
  'An app that asks to connect',
  z.object({
    kind: AppKindSchema,
    name: z.string(),
    address: z
      .string()
      .nullable()
      .describe('Where the person is sent back to. Empty for an app on the device'),
    described_by: z.string().nullable().describe('The site that says who the app is, if there is one'),
  }),
)

export const ConnectAnswerSchema = named(
  'ConnectAnswer',
  'What the approval page shows',
  z.discriminatedUnion('state', [
    z.object({
      state: z.literal('ask'),
      app: AskingAppSchema,
      person: z.string(),
      asks: z.array(RightSchema),
      suggested: ReachSchema,
      options: AppOptionsSchema,
    }),
    z.object({
      state: z.literal('problem'),
      problem: z.enum(['unknown_app', 'wrong_address', 'switched_off']),
    }),
    z.object({
      state: z.literal('back'),
      because: z.enum(['asked_wrongly', 'not_yours_to_give']),
      app: AskingAppSchema,
      url: z.string().describe('Tells the app that it did not work. Only go there when the person says so'),
    }),
  ]),
)

export const ConnectDecisionSchema = named(
  'ConnectDecision',
  'What the person answers on the approval page',
  z.object({
    query: z.string().max(10_000).describe('What the app asked with, as it stands in the address'),
    reach: ReachSchema.nullable().describe('Empty for no'),
  }),
)

export const ConnectBackSchema = named(
  'ConnectBack',
  'Where the person goes next',
  z.object({ url: z.string() }),
)
