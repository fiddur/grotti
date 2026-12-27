import { z } from 'zod'

import { DoneSchema, IdSchema, LangSchema, NameSchema, SeqSchema } from '../schemas/common.ts'
import { ChangesSchema, NoticesSchema } from '../schemas/lists.ts'
import { ConnectedAppsSchema, MeSchema } from '../schemas/me.ts'
import { area } from './define.ts'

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
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ name: NameSchema.optional(), lang: LangSchema.optional() }),
    output: MeSchema,
  },
  list_connected_apps: {
    method: 'GET',
    path: '/api/me/apps',
    about: 'The apps, assistants, phones and API keys that act for the person, and what each may do.',
    needs: { all: ['households:write'] },
    reads: true,
    input: z.object({}),
    output: ConnectedAppsSchema,
  },
  disconnect_app: {
    method: 'DELETE',
    path: '/api/me/apps/{app_id}',
    about: 'Take back what an app, an assistant, a phone or an API key may do. It stops at once.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ app_id: IdSchema }),
    output: DoneSchema,
  },
  get_changes: {
    method: 'GET',
    path: '/api/changes',
    about:
      'What has changed on the lists and in the households that the caller sees, after a change number. For apps that ask now and then. GET /api/events sends the same as it happens.',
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
      'What the person should know, such as a removed thing that was kept because someone else changed it.',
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
