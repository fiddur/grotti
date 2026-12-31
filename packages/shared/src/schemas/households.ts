import { z } from 'zod'

import { AuthorSchema, PersonSchema, TimeSchema } from './common.ts'
import { named } from './named.ts'

export const HouseholdRoleSchema = named(
  'HouseholdRole',
  'runs: may also change people, places, store order, labels and what is always at home',
  z.enum(['runs', 'member']),
)

export const MeasuresSchema = named(
  'Measures',
  'How weights and volumes are shown. kitchen: also krm, tsk, msk and dl. metric: g, kg, ml and l',
  z.enum(['kitchen', 'metric']),
)

export const PlaceSchema = named(
  'Place',
  'Where things are kept, such as a shelf or a freezer',
  z.object({
    id: z.string(),
    household_id: z.string(),
    name: z.string(),
    room: z.string().describe('Places with the same room are shown together. Empty when it has none'),
    position: z.int(),
  }),
)

export const SectionSchema = named(
  'Section',
  'A part of the store. Lists are sorted by the order of the sections',
  z.object({ id: z.string(), name: z.string() }),
)

export const LabelSchema = named(
  'Label',
  'What a household marks things on its lists with, such as “Needed now”',
  z.object({
    id: z.string(),
    name: z.string(),
    emoji: z
      .string()
      .nullable()
      .describe('Shown beside the name of a thing that has the label, in place of the name of the label'),
  }),
)

export const LabelsSchema = z.array(LabelSchema).optional()

export const MemberSchema = named(
  'Member',
  'Someone in a household',
  z.object({ person: PersonSchema, role: HouseholdRoleSchema, joined_at: TimeSchema }),
)

export const HouseholdSummarySchema = named(
  'HouseholdSummary',
  'A household that the caller is in',
  z.object({
    id: z.string(),
    name: z.string(),
    role: HouseholdRoleSchema,
    people: z.array(PersonSchema),
    list_count: z.int(),
  }),
)

export const HouseholdsSchema = named(
  'Households',
  'The households that the caller is in',
  z.object({ households: z.array(HouseholdSummarySchema) }),
)

export const HouseholdSchema = named(
  'Household',
  'A household with its people, its storage places, the order of its store and its labels',
  z.object({
    id: z.string(),
    name: z.string(),
    role: HouseholdRoleSchema,
    measures: MeasuresSchema,
    members: z.array(MemberSchema),
    places: z.array(PlaceSchema),
    sections: z.array(SectionSchema).describe('In the order you walk through the store'),
    labels: LabelsSchema.describe('What its things on lists can be marked with, in the order they are shown'),
  }),
)

export const InviteTargetSchema = named(
  'InviteTarget',
  'What the invited person gets into. All of them let someone new make an account',
  z.enum(['server', 'household', 'list']),
)

export const InviteSchema = named(
  'Invite',
  'An invitation. It works for one person, unless it is for many',
  z.object({
    id: z.string(),
    to: InviteTargetSchema,
    household_id: z.string().nullable(),
    list_id: z.string().nullable(),
    name: z.string().describe('The name of the server, household or list'),
    email: z.string().nullable(),
    made_by: AuthorSchema.nullable(),
    made_at: TimeSchema,
    expires_at: TimeSchema,
    used_by: PersonSchema.nullable(),
    for_many: z
      .boolean()
      .optional()
      .describe(
        'Everyone with the link can join, until it expires, someone leaves the household, or a member or a guest on its lists is removed or paused',
      ),
  }),
)

export const InvitesSchema = named(
  'Invites',
  'Invitations that the caller may see',
  z.object({ invites: z.array(InviteSchema) }),
)

export const NewInviteSchema = named(
  'NewInvite',
  'An invitation and its link. The link is only shown now',
  z.object({ invite: InviteSchema, url: z.string(), token: z.string(), emailed: z.boolean() }),
)

export const InviteOfferSchema = named(
  'InviteOffer',
  'What someone with the link is told before they join',
  z.object({
    to: InviteTargetSchema,
    name: z.string(),
    made_by: PersonSchema.nullable(),
    item_count: z.int().nullable().describe('How many things are on the list, for an invitation to a list'),
    expires_at: TimeSchema,
    is_in: z.boolean().optional().describe('The one who asks is signed in, and in already'),
  }),
)

export const JoinedSchema = named(
  'Joined',
  'What the caller now belongs to',
  z.object({
    to: InviteTargetSchema,
    household_id: z.string().nullable(),
    list_id: z.string().nullable(),
  }),
)
