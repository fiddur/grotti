import { z } from 'zod'

import { PersonSchema, TimeSchema } from './common.ts'
import { named } from './named.ts'

export const IcaLinkStateSchema = named(
  'IcaLinkState',
  'waiting: something has not been sent yet',
  z.enum(['in_step', 'waiting', 'sign_in_again']),
)

export const IcaUnknownSchema = named(
  'IcaUnknown',
  'An item that ICA does not know by its name',
  z.object({
    item_id: z.string(),
    name: z.string().describe('What it is called on the list'),
    name_there: z.string().describe('The name that ICA got'),
    thing_id: z
      .string()
      .nullable()
      .describe(
        'The thing in the pantry that ICA gets the name of. Null when the name on the list is what to change, and for those who may not see the pantry. If name_there then differs from name, it came from the pantry',
      ),
  }),
)

export const IcaGoodsSchema = named(
  'IcaGoods',
  'Names from ICA’s own list of goods, best first',
  z.object({ names: z.array(z.string()) }),
)

export const IcaLinkSchema = named(
  'IcaLink',
  'A Grotti list and the ICA list it goes with',
  z.object({
    list_id: z.string(),
    ica_name: z.string(),
    through: PersonSchema.describe('Whose ICA account it uses'),
    state: IcaLinkStateSchema,
    last_sent_at: TimeSchema.nullable(),
    last_fetched_at: TimeSchema.nullable(),
    not_placed: z
      .array(IcaUnknownSchema)
      .optional()
      .describe('What ICA does not know by its name, so that it cannot say where in the store it is'),
  }),
)

export const IcaStatusSchema = named(
  'IcaStatus',
  'How the person’s ICA account and the links on their lists are doing',
  z.object({
    available: z.boolean().describe('The server lets people link lists to ICA'),
    signed_in: z.boolean(),
    links: z.array(IcaLinkSchema),
  }),
)

export const IcaListSchema = named(
  'IcaList',
  'One of the person’s lists in ICA',
  z.object({ id: z.string(), name: z.string(), item_count: z.int() }),
)

export const IcaListsSchema = named(
  'IcaLists',
  'The person’s lists in ICA',
  z.object({ lists: z.array(IcaListSchema) }),
)
