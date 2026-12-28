import { z } from 'zod'

import { DoneSchema, IdSchema, NameSchema } from '../schemas/common.ts'
import { IcaGoodsSchema, IcaLinkSchema, IcaListsSchema, IcaStatusSchema } from '../schemas/ica.ts'
import { area } from './define.ts'

export const ica = area({
  get_ica_status: {
    method: 'GET',
    path: '/api/ica',
    about:
      'Whether the person is signed in to ICA, and how the links between ICA lists and the lists that the caller sees are doing.',
    needs: { all: ['lists:read'] },
    reads: true,
    input: z.object({}),
    output: IcaStatusSchema,
  },
  connect_ica: {
    method: 'POST',
    path: '/api/ica',
    about:
      'Sign in to ICA. The password is sent on to ICA and not saved. Grotti keeps an encrypted key that ICA gives.',
    needs: { all: ['account:write'] },
    reads: false,
    asks_others: true,
    input: z.object({
      personal_number: z.string().trim().min(10).max(13).describe('Personnummer'),
      password: z.string().min(1).max(200),
    }),
    output: IcaStatusSchema,
  },
  list_ica_lists: {
    method: 'GET',
    path: '/api/ica/lists',
    about: 'The person’s own lists in ICA.',
    needs: { all: ['account:write'] },
    reads: true,
    asks_others: true,
    input: z.object({}),
    output: IcaListsSchema,
  },
  find_ica_goods: {
    method: 'GET',
    path: '/api/ica/goods',
    about:
      'What ICA calls its goods, in Swedish. ICA knows where in the store something with such a name is. Empty until a list is linked to ICA.',
    needs: { all: ['lists:read'] },
    reads: true,
    input: z.object({ q: z.string().trim().min(1).max(200).describe('The start of a word') }),
    output: IcaGoodsSchema,
  },
  link_ica_list: {
    method: 'POST',
    path: '/api/lists/{list_id}/ica',
    about:
      'Link a list to an ICA list, through the person’s ICA account. Things, amounts and ticks then go both ways. Give ica_list_id, or new_name for a new list in ICA.',
    needs: { all: ['lists:write', 'account:write'] },
    reads: false,
    asks_others: true,
    input: z.object({
      list_id: IdSchema,
      ica_list_id: z.string().min(1).max(200).optional(),
      new_name: NameSchema.optional(),
    }),
    output: IcaLinkSchema,
  },
  unlink_ica_list: {
    method: 'DELETE',
    path: '/api/lists/{list_id}/ica',
    about:
      'Stop the link to ICA. Both lists keep what they have. For the one whose ICA account it uses, and the one who made the list.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema }),
    output: DoneSchema,
  },
  sync_ica_now: {
    method: 'POST',
    path: '/api/lists/{list_id}/ica/sync',
    about: 'Send to and fetch from ICA now, instead of waiting for the next time.',
    needs: { all: ['lists:write'] },
    reads: false,
    asks_others: true,
    input: z.object({ list_id: IdSchema }),
    output: IcaLinkSchema,
  },
  disconnect_ica: {
    method: 'DELETE',
    path: '/api/ica',
    about: 'Sign out of ICA and stop all links that use the person’s ICA account.',
    needs: { all: ['account:write'] },
    reads: false,
    asks_others: true,
    input: z.object({}),
    output: DoneSchema,
  },
})
