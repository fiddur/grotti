import { z } from 'zod'

import { isEmoji } from '../emojis.ts'
import { DoneSchema, IdSchema, NameSchema } from '../schemas/common.ts'
import {
  HouseholdRoleSchema,
  HouseholdSchema,
  HouseholdsSchema,
  MeasuresSchema,
} from '../schemas/households.ts'
import { named } from '../schemas/named.ts'
import { area } from './define.ts'

const SectionInputSchema = named(
  'SectionInput',
  'A section of the store. Without an id it is a new one',
  z.object({ id: IdSchema.optional(), name: NameSchema }),
)

const LabelInputSchema = named(
  'LabelInput',
  'A label. Without an id it is a new one',
  z.object({
    id: IdSchema.optional(),
    name: z.string().trim().min(1).max(40),
    emoji: z
      .string()
      .max(40)
      .refine(isEmoji, 'Give one emoji')
      .nullable()
      .describe('One emoji, which is shown on a row in place of the name. null shows the name'),
  }),
)

export const households = area({
  list_households: {
    method: 'GET',
    path: '/api/households',
    about: 'The households that the person is in. An app sees only those it may use.',
    needs: { one_of: ['pantry:read', 'households:write'] },
    reads: true,
    input: z.object({}),
    output: HouseholdsSchema,
  },
  create_household: {
    method: 'POST',
    path: '/api/households',
    about:
      'Start a household. The person then runs it. It gets the usual sections of a store, and two labels to start with.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ name: NameSchema }),
    output: HouseholdSchema,
  },
  get_household: {
    method: 'GET',
    path: '/api/households/{household_id}',
    about: 'A household: its people, storage places, store order and labels.',
    needs: { one_of: ['pantry:read', 'households:write'] },
    reads: true,
    input: z.object({ household_id: IdSchema }),
    output: HouseholdSchema,
  },
  update_household: {
    method: 'PATCH',
    path: '/api/households/{household_id}',
    about: 'Change the name of a household, or how weights and volumes are shown. For those who run it.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({
      household_id: IdSchema,
      name: NameSchema.optional(),
      measures: MeasuresSchema.optional(),
    }),
    output: HouseholdSchema,
  },
  set_member_role: {
    method: 'PUT',
    path: '/api/households/{household_id}/members/{account_id}/role',
    about: 'Choose who runs the household. For those who run it. Someone always has to.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ household_id: IdSchema, account_id: IdSchema, role: HouseholdRoleSchema }),
    output: HouseholdSchema,
  },
  remove_member: {
    method: 'DELETE',
    path: '/api/households/{household_id}/members/{account_id}',
    about: 'Remove someone from the household. They lose its lists and its pantry. For those who run it.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ household_id: IdSchema, account_id: IdSchema }),
    output: HouseholdSchema,
  },
  leave_household: {
    method: 'POST',
    path: '/api/households/{household_id}/leave',
    about:
      'Leave a household. The person loses its lists and its pantry, and so do the apps they connected. The only one who runs it has to choose someone else first. When the only person in it leaves, the household is deleted with its lists and pantry, which has to be asked for with and_delete.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({
      household_id: IdSchema,
      and_delete: z
        .boolean()
        .optional()
        .describe('Needed when nobody else is in the household, since it is then deleted'),
    }),
    output: DoneSchema,
  },
  set_store_order: {
    method: 'PUT',
    path: '/api/households/{household_id}/sections',
    about:
      'Set the sections of the store, in the order you walk through it. Send all of them: one that is left out is removed. For those who run the household.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({
      household_id: IdSchema,
      sections: z.array(SectionInputSchema).max(100),
      before: z
        .array(SectionInputSchema)
        .max(100)
        .optional()
        .describe(
          'The sections as they were when you read them. If someone has changed them since, the answer is conflict and nothing is changed',
        ),
    }),
    output: HouseholdSchema,
  },
  set_labels: {
    method: 'PUT',
    path: '/api/households/{household_id}/labels',
    about:
      'Set the labels that things on the household’s lists can be marked with, in the order they are shown. Send all of them: one that is left out is removed, also from the things that have it. For those who run the household.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({
      household_id: IdSchema,
      labels: z.array(LabelInputSchema).max(30),
      before: z
        .array(LabelInputSchema)
        .max(30)
        .optional()
        .describe(
          'The labels as they were when you read them. If someone has changed them since, the answer is conflict and nothing is changed',
        ),
    }),
    output: HouseholdSchema,
  },
})
