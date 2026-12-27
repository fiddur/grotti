import { z } from 'zod'

import { rights } from '../rights.ts'
import { LangSchema, TimeSchema } from './common.ts'
import { named } from './named.ts'

export const RightSchema = z.enum(rights)

export const ServerRoleSchema = z
  .enum(['user', 'admin', 'superadmin'])
  .describe('admin: may also invite, pause and remove users. superadmin: may also change settings and roles')

export const MeSchema = named(
  'Me',
  'The person that the caller acts for, and what the caller may do',
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().nullable(),
    lang: LangSchema,
    role: ServerRoleSchema,
    app: z.string().nullable().describe('The connected app that is asking, if it is one'),
    rights: z.array(RightSchema),
  }),
)

export const PickedSchema = named(
  'Picked',
  'A list or a household that an app may use',
  z.object({ id: z.string(), name: z.string() }),
)

export const ConnectedAppSchema = named(
  'ConnectedApp',
  'An app, an assistant, a phone or an API key that acts for the person',
  z.object({
    id: z.string(),
    kind: z.enum(['app', 'assistant', 'phone', 'key']),
    name: z.string(),
    address: z.string().nullable(),
    rights: z.array(RightSchema),
    every_list: z.boolean().describe('Not only the picked lists'),
    every_household: z.boolean().describe('Not only the picked households'),
    lists: z.array(PickedSchema),
    households: z.array(PickedSchema).describe('The households whose pantry it may use'),
    app_version: z.string().nullable(),
    connected_at: TimeSchema,
    last_used_at: TimeSchema.nullable(),
  }),
)

export const ConnectedAppsSchema = named(
  'ConnectedApps',
  'Everything that acts for the person',
  z.object({ apps: z.array(ConnectedAppSchema) }),
)
