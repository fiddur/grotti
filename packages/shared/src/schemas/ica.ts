import { z } from 'zod'

import { PersonSchema, TimeSchema } from './common.ts'
import { named } from './named.ts'

export const IcaLinkStateSchema = named(
  'IcaLinkState',
  'waiting: something has not been sent yet',
  z.enum(['in_step', 'waiting', 'sign_in_again']),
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
