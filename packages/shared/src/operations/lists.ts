import { z } from 'zod'

import { DoneSchema, IdSchema, NameSchema, sent } from '../schemas/common.ts'
import {
  ListLangSchema,
  ListSortSchema,
  ListSummarySchema,
  ShoppingListSchema,
  ShoppingListsSchema,
  WrittenSchema,
} from '../schemas/lists.ts'
import { area } from './define.ts'

const whose = IdSchema.nullable().describe(
  'Everyone in this household sees the list. null: only the person, and guests they invite',
)

export const lists = area({
  list_lists: {
    method: 'GET',
    path: '/api/lists',
    about:
      'The lists that the person sees, in all their households and outside them, with how much is left on each. An app sees only those it may use.',
    needs: { one_of: ['lists:read', 'lists:add'] },
    reads: true,
    input: z.object({
      household_id: IdSchema.optional().describe('Only the lists of this household'),
      deleted: z.boolean().optional().describe('Instead the deleted lists that the person can bring back'),
    }),
    output: ShoppingListsSchema,
  },
  create_list: {
    method: 'POST',
    path: '/api/lists',
    about:
      'Make a list, for a household or only for the person. An app may use the lists it makes, and can make them in the households that it knows from its lists or that were picked for it.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ name: NameSchema, household_id: whose }),
    output: ShoppingListSchema,
  },
  get_list: {
    method: 'GET',
    path: '/api/lists/{list_id}',
    about:
      'One list and everything on it: amounts, what each amount is for, who ticked what, and comments. Items are in the order things were added, and sections in store order.',
    needs: { all: ['lists:read'] },
    reads: true,
    input: z.object({ list_id: IdSchema }),
    output: ShoppingListSchema,
  },
  update_list: {
    method: 'PATCH',
    path: '/api/lists/{list_id}',
    about: 'Change the name or the sorting of a list, or the language that things on it are shown in.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({
      list_id: IdSchema,
      name: NameSchema.optional(),
      sort: ListSortSchema.optional(),
      lang: ListLangSchema.optional(),
    }),
    output: ListSummarySchema,
  },
  start_shopping: {
    method: 'POST',
    path: '/api/lists/{list_id}/start-shopping',
    about:
      'Say that the person starts to shop from a list. Others who see the list are told who is shopping, until stop_shopping or until the person has done nothing on the list for 3 hours. What was left for next time before this is to be shown again.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema, ...sent }),
    output: WrittenSchema,
  },
  stop_shopping: {
    method: 'POST',
    path: '/api/lists/{list_id}/stop-shopping',
    about: 'Say that the person is done shopping from a list. Nothing on the list changes.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema, ...sent }),
    output: WrittenSchema,
  },
  set_list_household: {
    method: 'PUT',
    path: '/api/lists/{list_id}/household',
    about: 'Choose who sees a list: a household, or only the person. For the one who made it.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema, household_id: whose }),
    output: ShoppingListSchema,
  },
  delete_list: {
    method: 'DELETE',
    path: '/api/lists/{list_id}',
    about: 'Delete a list. It can be brought back for 30 days. For the one who made it.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema }),
    output: DoneSchema,
  },
  restore_list: {
    method: 'POST',
    path: '/api/lists/{list_id}/restore',
    about: 'Bring back a deleted list, with everything on it. For the one who made it.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema }),
    output: ShoppingListSchema,
  },
  remove_guest: {
    method: 'DELETE',
    path: '/api/lists/{list_id}/guests/{account_id}',
    about: 'Stop sharing a list with someone outside the household. For the one who made it.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema, account_id: IdSchema }),
    output: ListSummarySchema,
  },
  leave_list: {
    method: 'POST',
    path: '/api/lists/{list_id}/leave',
    about: 'Leave a list that someone else shared with the person as a guest.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema }),
    output: DoneSchema,
  },
})
