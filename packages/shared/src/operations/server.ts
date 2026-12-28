import { z } from 'zod'

import { DoneSchema, IdSchema, LangChoiceSchema, NameSchema } from '../schemas/common.ts'
import { OneTimeLinkSchema, ServerRoleSchema } from '../schemas/me.ts'
import { ServerSettingsSchema, UserSchema, UsersSchema, WhoCanJoinSchema } from '../schemas/server.ts'
import { area } from './define.ts'

const needs = { all: ['server:write'] } as const

const owns_account = { all: ['server:write', 'account:write'] } as const

export const server = area({
  list_users: {
    method: 'GET',
    path: '/api/server/users',
    about:
      'Everyone with an account on this server. For admins. What is on their lists is not shown. People who are invited are in list_invites.',
    needs,
    reads: true,
    input: z.object({}),
    output: UsersSchema,
  },
  set_user_role: {
    method: 'PUT',
    path: '/api/server/users/{account_id}/role',
    about: 'Choose who is admin or superadmin. For superadmins. There is always at least one superadmin.',
    needs: owns_account,
    reads: false,
    input: z.object({ account_id: IdSchema, role: ServerRoleSchema }),
    output: UserSchema,
  },
  pause_user: {
    method: 'POST',
    path: '/api/server/users/{account_id}/pause',
    about:
      'Sign someone out everywhere and stop them from signing in, without deleting what they have done. Links for many to households that they are in, or see a list of, stop working. For admins. Only a superadmin can pause another admin.',
    needs,
    reads: false,
    input: z.object({ account_id: IdSchema }),
    output: UserSchema,
  },
  resume_user: {
    method: 'POST',
    path: '/api/server/users/{account_id}/resume',
    about: 'Let a paused person sign in again. For admins. Only a superadmin can do it for another admin.',
    needs,
    reads: false,
    input: z.object({ account_id: IdSchema }),
    output: UserSchema,
  },
  remove_user: {
    method: 'DELETE',
    path: '/api/server/users/{account_id}',
    about:
      'Delete an account, the lists only that person sees and the households only they are in. What they did on shared lists stays, with their name. A household that nobody runs any more is then run by the one who has been in it longest. Cannot be undone. For admins. Only a superadmin can remove another admin.',
    needs,
    reads: false,
    input: z.object({ account_id: IdSchema }),
    output: DoneSchema,
  },
  make_sign_in_link: {
    method: 'POST',
    path: '/api/server/users/{account_id}/sign-in-link',
    about:
      'Make a link that lets someone who is locked out in once, to add a new way to sign in. It lasts for 10 minutes, and they are told who made it. For superadmins.',
    needs: owns_account,
    reads: false,
    input: z.object({ account_id: IdSchema }),
    output: OneTimeLinkSchema,
  },
  send_test_email: {
    method: 'POST',
    path: '/api/server/test-email',
    about: 'Send an email, to see that the settings work. For superadmins.',
    needs,
    reads: false,
    asks_others: true,
    input: z.object({
      to: z.email().max(200).optional().describe('Without it, the address of the person who asks'),
    }),
    output: DoneSchema,
  },
  get_server_settings: {
    method: 'GET',
    path: '/api/server/settings',
    about: 'The settings of the server, and which phones have an app that is too old. For superadmins.',
    needs,
    reads: true,
    input: z.object({}),
    output: ServerSettingsSchema,
  },
  update_server_settings: {
    method: 'PATCH',
    path: '/api/server/settings',
    about:
      'Change the settings of the server. What is left out stays as it is. Secrets are set in the browser, and are forgotten when the server they belong to changes. Who gets in, the address, who runs the server, ways to sign in and email need the right account:write too, so other apps cannot change them. For superadmins.',
    needs,
    reads: false,
    input: z.object({
      name: NameSchema.optional(),
      address: z
        .url({ protocol: /^https?$/ })
        .max(300)
        .optional()
        .describe(
          'Passkeys only work on this address, so a new one means that everyone has to make a new passkey',
        ),
      run_by: z
        .string()
        .trim()
        .max(200)
        .optional()
        .describe('Who runs the server. Anyone can read it on /privacy and /terms'),
      contact_email: z
        .string()
        .trim()
        .max(200)
        .regex(/^(?:[^\s@]+@[^\s@]+)?$/)
        .optional()
        .describe('Where people ask about their data. Anyone can read it on /privacy and /terms'),
      default_lang: LangChoiceSchema.optional().describe(
        'For everyone who has not chosen a language. auto: that of their phone or browser',
      ),
      who_can_join: WhoCanJoinSchema.optional(),
      byggvir_on: z.boolean().optional(),
      byggvir_any_address: z.boolean().optional(),
      byggvir_addresses: z.array(z.url().max(300)).max(100).optional(),
      ica_on: z.boolean().optional(),
      google_on: z.boolean().optional(),
      google_client_id: z.string().trim().max(300).optional(),
      oidc_on: z.boolean().optional(),
      oidc_name: z.string().trim().max(100).optional(),
      oidc_address: z.url().max(300).optional(),
      oidc_client_id: z.string().trim().max(300).optional(),
      email_on: z.boolean().optional(),
      email_server: z.string().trim().max(300).optional(),
      email_port: z.int().min(1).max(65_535).optional(),
      email_user: z.string().trim().max(300).optional(),
      email_sender: z.string().trim().max(300).optional(),
      mcp_on: z.boolean().optional(),
      keys_on: z.boolean().optional(),
      apps_on: z.boolean().optional(),
      offers_android_app: z.boolean().optional(),
    }),
    output: ServerSettingsSchema,
  },
})
