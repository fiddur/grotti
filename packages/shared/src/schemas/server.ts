import { z } from 'zod'

import { LangChoiceSchema, PictureIdSchema, TimeSchema } from './common.ts'
import { ServerRoleSchema } from './me.ts'
import { named } from './named.ts'

export const UserSchema = named(
  'User',
  'Someone with an account on this server',
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().nullable(),
    role: ServerRoleSchema,
    paused: z.boolean(),
    signs_in_with: z.array(z.string()).describe('passkey, google, or the name of the own sign-in service'),
    households: z.array(z.string()).describe('Their names'),
    joined_at: TimeSchema,
    last_here_at: TimeSchema.nullable(),
    picture: PictureIdSchema,
  }),
)

export const UsersSchema = named(
  'Users',
  'Everyone with an account on this server',
  z.object({ users: z.array(UserSchema) }),
)

export const PhoneSchema = named(
  'Phone',
  'A phone with the Grotti app',
  z.object({
    name: z.string(),
    app_version: z.string().nullable(),
    can_sync: z.boolean(),
    last_used_at: TimeSchema.nullable(),
  }),
)

export const WhoCanJoinSchema = named(
  'WhoCanJoin',
  'Who may make an account',
  z.enum(['invited', 'anyone', 'nobody']),
)

export const ServerSettingsSchema = named(
  'ServerSettings',
  'What the superadmin has chosen. Secrets are never included',
  z.object({
    name: z.string(),
    address: z.string().nullable(),
    run_by: z.string().optional().describe('Who runs the server. Empty until it is written'),
    contact_email: z
      .string()
      .optional()
      .describe('Where to ask about personal data. Empty until it is written'),
    default_lang: LangChoiceSchema.optional().describe(
      'For everyone who has not chosen a language. auto: that of their phone or browser',
    ),
    who_can_join: WhoCanJoinSchema,
    byggvir_on: z.boolean(),
    byggvir_any_address: z.boolean().describe('Any public address, not only the listed ones'),
    byggvir_addresses: z.array(z.string()),
    ica_on: z.boolean(),
    google_on: z.boolean(),
    google_client_id: z.string().nullable(),
    google_secret_saved: z.boolean(),
    oidc_on: z.boolean(),
    oidc_name: z.string().nullable(),
    oidc_address: z.string().nullable(),
    oidc_client_id: z.string().nullable(),
    oidc_secret_saved: z.boolean(),
    email_on: z.boolean(),
    email_server: z.string().nullable(),
    email_port: z.int().nullable(),
    email_user: z.string().nullable(),
    email_password_saved: z.boolean(),
    email_sender: z.string().nullable(),
    mcp_on: z.boolean(),
    keys_on: z.boolean().describe('People can make API keys'),
    apps_on: z.boolean().describe('Other apps can ask to connect'),
    offers_android_app: z.boolean(),
    phones: z.array(PhoneSchema),
  }),
)
