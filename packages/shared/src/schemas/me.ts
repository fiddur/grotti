import { z } from 'zod'

import { langFrom } from '../lang.ts'
import { pictureFrom } from '../people.ts'
import { rights } from '../rights.ts'
import { LangSchema, PictureIdSchema, TimeSchema } from './common.ts'
import { named } from './named.ts'

export const RightSchema = named(
  'Right',
  'Something that an app may do. lists:write includes lists:read and lists:add, and pantry:write includes pantry:read. account:write is the person’s own account and connections, and only for Grotti’s own apps',
  z.enum(rights),
)

export const AppKindSchema = named(
  'AppKind',
  'phone: Grotti’s own app. key: made by hand for a script',
  z.enum(['app', 'assistant', 'phone', 'key']),
)

export const ServerRoleSchema = named(
  'ServerRole',
  'admin: may also invite, pause and remove users. superadmin: may also change settings and roles',
  z.enum(['user', 'admin', 'superadmin']),
)

export const LangFromSchema = named(
  'LangFrom',
  'person: they have chosen it themselves. server: it is the default of the server. device: nobody has chosen, so an app shows the language of the phone or the browser that it runs on',
  z.enum(langFrom),
)

export const PictureFromSchema = named(
  'PictureFrom',
  'own: the person has chosen a picture. google: the one of their Google account, if they sign in with it. letter: no picture, only the first letter of the name',
  z.enum(pictureFrom),
)

export const PictureChoiceSchema = named(
  'PictureChoice',
  'google: the picture of their Google account. letter: no picture',
  z.enum(['google', 'letter']),
)

export const MeSchema = named(
  'Me',
  'The person that the caller acts for, and what the caller may do',
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().nullable().describe('Empty for an app without the right account:write'),
    lang: LangSchema.describe(
      'The language that the server writes to them in. Where nobody has chosen, the one their browser had when they joined',
    ),
    lang_from: LangFromSchema.optional().describe('Who has chosen the language'),
    role: ServerRoleSchema.nullable().describe('Empty for an app without the right account:write'),
    app: z.string().nullable().describe('The connected app that is asking, if it is one'),
    rights: z.array(RightSchema),
    picture: PictureIdSchema,
    picture_from: PictureFromSchema.optional().describe(
      'Which picture the person wants. Left out for an app without the right account:write',
    ),
    google_picture: PictureIdSchema.describe(
      'The id of the picture from their Google account, also when another one is shown. Left out when there is none, and for an app without the right account:write',
    ),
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
    kind: AppKindSchema,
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

export const ListChoiceSchema = named(
  'ListChoice',
  'A list that the person can let an app use',
  z.object({
    id: z.string(),
    name: z.string(),
    household_name: z.string().nullable().describe('Empty for a list outside the households'),
  }),
)

export const AppOptionsSchema = named(
  'AppOptions',
  'What the person can choose between when an app is let in or changed, or an API key is made',
  z.object({
    rights: z.array(RightSchema),
    lists: z.array(ListChoiceSchema),
    households: z.array(PickedSchema),
    address: z
      .string()
      .nullable()
      .describe('The address of the server, where assistants add /mcp. Empty when its admin has not said it'),
    mcp_on: z.boolean().describe('Assistants can connect to /mcp on this server'),
    keys_on: z.boolean().describe('People can make API keys'),
  }),
)

export const NewApiKeySchema = named(
  'NewApiKey',
  'An API key. The key itself is only shown now',
  z.object({ app: ConnectedAppSchema, key: z.string() }),
)

export const OneTimeLinkSchema = named(
  'OneTimeLink',
  'A link that signs someone in once. It is only shown now',
  z.object({ url: z.string(), expires_at: TimeSchema }),
)

export const SignInSchema = named(
  'SignIn',
  'A way to sign in',
  z.object({
    id: z.string(),
    kind: z.string().describe('passkey, google or oidc'),
    name: z.string().describe('The name of the passkey, or the email address or name at the other service'),
    works: z
      .boolean()
      .describe(
        'Whether it works now. A passkey stops working when the server moves to another address, and a service when it is turned off',
      ),
    created_at: TimeSchema,
    last_used_at: TimeSchema.nullable(),
  }),
)

export const SignInsSchema = named(
  'SignIns',
  'The person’s ways to sign in',
  z.object({ sign_ins: z.array(SignInSchema) }),
)
