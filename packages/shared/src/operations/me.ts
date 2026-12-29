import { z } from 'zod'

import { DoneSchema, IdSchema, LangChoiceSchema, NameSchema, SeqSchema } from '../schemas/common.ts'
import { ChangesSchema, NoticesSchema } from '../schemas/lists.ts'
import {
  AppOptionsSchema,
  ConnectedAppSchema,
  ConnectedAppsSchema,
  MeSchema,
  NewApiKeySchema,
  OneTimeLinkSchema,
  PictureChoiceSchema,
  RightSchema,
  SignInsSchema,
} from '../schemas/me.ts'
import { area } from './define.ts'

const IdsSchema = z.array(IdSchema).max(500)

const reach = {
  rights: z.array(RightSchema).max(20).optional(),
  every_list: z.boolean().optional().describe('All lists that the person sees, new ones too'),
  list_ids: IdsSchema.optional().describe('Only these lists'),
  every_household: z.boolean().optional().describe('The pantries of all the person’s households'),
  household_ids: IdsSchema.optional().describe('Only the pantries of these households'),
}

export const me = area({
  get_me: {
    method: 'GET',
    path: '/api/me',
    about: 'Who the caller acts for, and what the caller may do.',
    needs: 'sign_in',
    reads: true,
    input: z.object({}),
    output: MeSchema,
  },
  update_me: {
    method: 'PATCH',
    path: '/api/me',
    about: 'Change the person’s name, which others see on what they do, or their language.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({
      name: NameSchema.optional(),
      lang: LangChoiceSchema.optional().describe(
        'auto: the default of the server, and without one the language of the phone or browser',
      ),
    }),
    output: MeSchema,
  },
  set_picture: {
    method: 'PUT',
    path: '/api/me/picture',
    about: 'Give the person a picture of their own, which others see beside their name.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({
      image: z
        .string()
        .min(1)
        .max(400_000)
        .describe(
          'A JPEG or PNG in base64, of at most 1024 × 1024 pixels and 300 kB. It is shown as a circle',
        ),
    }),
    output: MeSchema,
  },
  choose_picture: {
    method: 'PATCH',
    path: '/api/me/picture',
    about: 'Show the picture from the person’s Google account, or none. A picture of their own is deleted.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({ from: PictureChoiceSchema }),
    output: MeSchema,
  },
  list_connected_apps: {
    method: 'GET',
    path: '/api/me/apps',
    about: 'The apps, assistants, phones and API keys that act for the person, and what each may do.',
    needs: { all: ['account:write'] },
    reads: true,
    input: z.object({}),
    output: ConnectedAppsSchema,
  },
  get_app_options: {
    method: 'GET',
    path: '/api/me/app-options',
    about: 'The rights, lists and households that the person can give to an app or an API key.',
    needs: { all: ['account:write'] },
    reads: true,
    input: z.object({}),
    output: AppOptionsSchema,
  },
  update_connected_app: {
    method: 'PATCH',
    path: '/api/me/apps/{app_id}',
    about:
      'Change what an app, an assistant or an API key may do, and which lists and pantries it may use. What is left out stays as it is. list_ids and household_ids replace the ones picked before, and end every_list and every_household. Lists are only kept together with a right to lists, and households with a right to pantries or households. server:write can only be given by an admin, and account:write by nobody.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({ app_id: IdSchema, ...reach }),
    output: ConnectedAppSchema,
  },
  create_api_key: {
    method: 'POST',
    path: '/api/me/keys',
    about: 'Make an API key for a script or a screen. It has no rights except those that are given.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({ name: NameSchema, ...reach }),
    output: NewApiKeySchema,
  },
  make_phone_link: {
    method: 'POST',
    path: '/api/me/phone-link',
    about:
      'Make a link, to show as a QR code, that signs the person in on the Android app. It works once and for 10 minutes, and replaces the last one.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({}),
    output: OneTimeLinkSchema,
  },
  list_sign_ins: {
    method: 'GET',
    path: '/api/me/sign-ins',
    about: 'The person’s ways to sign in. New ones are added in the browser.',
    needs: { all: ['account:write'] },
    reads: true,
    input: z.object({}),
    output: SignInsSchema,
  },
  remove_sign_in: {
    method: 'DELETE',
    path: '/api/me/sign-ins/{sign_in_id}',
    about:
      'Remove a way to sign in, and sign the person out of other browsers. The last one that works cannot be removed.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({ sign_in_id: IdSchema }),
    output: SignInsSchema,
  },
  disconnect_app: {
    method: 'DELETE',
    path: '/api/me/apps/{app_id}',
    about: 'Take back what an app, an assistant, a phone or an API key may do. It stops at once.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({ app_id: IdSchema }),
    output: DoneSchema,
  },
  get_changes: {
    method: 'GET',
    path: '/api/changes',
    about:
      'What has changed on the lists and in the households that the caller sees, after a change number. For apps that ask now and then. GET /api/events sends the same as it happens. When list_added comes for a list that the caller has already, read it again.',
    needs: { one_of: ['lists:read', 'pantry:read'] },
    reads: true,
    input: z.object({
      after: SeqSchema.describe(
        'The number called seen in the last answer. Start with the one from get_list or get_pantry',
      ),
      limit: z.int().min(1).max(500).optional(),
    }),
    output: ChangesSchema,
  },
  list_notices: {
    method: 'GET',
    path: '/api/notices',
    about:
      'What the person should know, such as a removed thing that was kept because someone else changed it. An app gets only what is about the lists and pantries it may read.',
    needs: { all: ['lists:read'] },
    reads: true,
    input: z.object({}),
    output: NoticesSchema,
  },
  dismiss_notice: {
    method: 'DELETE',
    path: '/api/notices/{notice_id}',
    about: 'Stop showing a notice. What it is about stays as it is.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ notice_id: IdSchema }),
    output: DoneSchema,
  },
})
