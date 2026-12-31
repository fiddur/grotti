import { z } from 'zod'

import { listLangs } from '../lang.ts'
import { AuthorSchema, PersonSchema, QuantitySchema, SeqSchema, TimeSchema } from './common.ts'
import { HouseholdSchema, LabelsSchema, SectionSchema } from './households.ts'
import { IcaLinkStateSchema } from './ica.ts'
import { DeedSchema, ItemSchema, KeptSchema, StockLevelSchema, ThingSchema } from './items.ts'
import { named } from './named.ts'

export const ListSortSchema = named(
  'ListSort',
  'How the list is sorted when nobody is shopping. added: in the order things were added. store and name: by name. While someone shops, it is always in the order you walk through the store. Older apps show store in that order all the time',
  z.enum(['store', 'name', 'added']),
)

export const ListLangSchema = named(
  'ListLang',
  'as_written: each thing is called what someone wrote. Otherwise things are shown by their name in that language, when the pantry knows it',
  z.enum(listLangs),
)

export const SeenAsSchema = named(
  'SeenAs',
  'Why the caller sees a list',
  z.enum(['maker', 'member', 'guest']),
)

export const LatestSchema = named(
  'Latest',
  'The last thing that happened on a list',
  z.object({ by: AuthorSchema, at: TimeSchema, did: DeedSchema, name: z.string().nullable() }),
)

export const GuestSchema = named(
  'Guest',
  'Someone outside the household who sees a list',
  z.object({ person: PersonSchema, joined_at: TimeSchema }),
)

export const FeedingAppSchema = named(
  'FeedingApp',
  'An app that keeps what it needs on a list up to date',
  z.object({
    name: z.string(),
    address: z.string().nullable().describe('Its site, to open in a browser, when Grotti knows it'),
    last_sent_at: TimeSchema,
  }),
)

const summary = {
  id: z.string(),
  seq: SeqSchema.describe('The number of its last change'),
  name: z.string(),
  sort: ListSortSchema,
  lang: ListLangSchema.optional().describe('The language that things on the list are shown in'),
  household_id: z
    .string()
    .nullable()
    .describe('Everyone in this household sees the list. Empty for “Only me”, and for guests'),
  seen_as: SeenAsSchema,
  can_manage: z.boolean().describe('May delete it and choose who sees it'),
  made_by: PersonSchema.nullable(),
  left: z.int().describe('How many things are left to buy: neither ticked off nor enough at home'),
  ticked: z.int(),
  people: z.array(PersonSchema).describe('Everyone who sees it, guests too'),
  guests: z.array(GuestSchema),
  fed_by: z.array(FeedingAppSchema).describe('The other apps that keep the list up to date'),
  here: z.array(PersonSchema).describe('Who has it open now'),
  ticking: PersonSchema.nullable().describe('Who is ticking things off right now'),
  shopping: z.array(PersonSchema).optional().describe('Who has said that they are shopping from it now'),
  shopped_at: TimeSchema.optional().describe(
    'When somebody last started to shop from it. What was left for next time after this is still to be marked so. Left out when nobody has',
  ),
  latest: LatestSchema.nullable(),
  ica_name: z.string().nullable().describe('The ICA list it goes with'),
  ica_state: IcaLinkStateSchema.optional().describe(
    'How the link to ICA is doing. Left out when there is none',
  ),
  ica_through: PersonSchema.optional().describe('Whose ICA account the link uses'),
  deleted_at: TimeSchema.nullable(),
}

export const ListSummarySchema = named(
  'ListSummary',
  'A list, without what is on it. An app that may only add to lists gets no people and nothing about what has happened: people, guests, here, shopping and fed_by are empty, made_by, ticking and latest are null, and ica_through and shopped_at are left out',
  z.object(summary),
)

export const ShoppingListsSchema = named(
  'ShoppingLists',
  'The lists that the caller sees',
  z.object({ lists: z.array(ListSummarySchema) }),
)

export const ShoppingListSchema = named(
  'ShoppingList',
  'A list and everything on it',
  z.object({
    list: ListSummarySchema,
    sections: z.array(SectionSchema).describe('In the order you walk through the store'),
    labels: LabelsSchema.describe(
      'What things on the list can be marked with, in the order they are shown. Empty for a list without a household',
    ),
    items: z.array(ItemSchema),
    seen: SeqSchema.describe('The last change number that this answer includes'),
  }),
)

export const SuggestionSchema = named(
  'Suggestion',
  'Something the person may want to add',
  z.object({
    name: z.string(),
    thing_id: z.string().nullable(),
    thing_name: z
      .string()
      .optional()
      .describe(
        'What the pantry calls it, when the list calls it something else. Two things can have the same name in a language',
      ),
    item_id: z.string().nullable().describe('The item, when it is on the list already'),
    on_list: z.array(QuantitySchema),
    bought_every_days: z.number().nullable().describe('How often the household buys it'),
    level: StockLevelSchema.nullable().describe('How it is at home. Empty for guests'),
    at_home: z.array(QuantitySchema).describe('What is at home. Empty for guests'),
    is_from_ica: z
      .boolean()
      .optional()
      .describe('A name from ICA’s goods, for a list that is linked to ICA. Nobody here has used it'),
  }),
)

export const SuggestionsSchema = named(
  'Suggestions',
  'Best first',
  z.object({ suggestions: z.array(SuggestionSchema) }),
)

export const NoticeKindSchema = named(
  'NoticeKind',
  'What a notice is about',
  z.enum(['item_kept', 'thing_kept', 'deleted_list_changed', 'sign_in_link_made', 'app_stopped']),
)

export const NoticeSchema = named(
  'Notice',
  'Something the person should know',
  z.object({
    id: z.string(),
    kind: NoticeKindSchema,
    at: TimeSchema,
    by: AuthorSchema.nullable(),
    name: z.string().describe('What it is about: the item, the thing, the list or the app'),
    list_id: z.string().nullable(),
    household_id: z.string().nullable(),
    item_id: z.string().nullable(),
    thing_id: z.string().nullable(),
    kept: KeptSchema.nullable(),
  }),
)

export const NoticesSchema = named(
  'Notices',
  'What the person has not dismissed, newest first',
  z.object({ notices: z.array(NoticeSchema) }),
)

export const changeKinds = [
  'item',
  'thing',
  'list',
  'list_added',
  'list_gone',
  'household',
  'household_added',
  'household_gone',
  'notice',
] as const

export const ChangeKindSchema = named('ChangeKind', 'What a change is about', z.enum(changeKinds))

export const ChangeSchema = named(
  'Change',
  'One change, with the object as it is now. Only the field named by kind is filled in. After list_added or household_added, read the whole list or pantry. After list_gone or household_gone, delete the copy. A removed item or thing comes with its removed field filled in, and a notice is empty when it has been dismissed or is about something that the caller no longer sees',
  z.object({
    seq: SeqSchema,
    at: TimeSchema,
    by: AuthorSchema.nullable(),
    kind: ChangeKindSchema,
    id: z.string().describe('The id of the object'),
    list_id: z.string().nullable(),
    household_id: z.string().nullable(),
    item: ItemSchema.nullable(),
    thing: ThingSchema.nullable(),
    list: ListSummarySchema.nullable(),
    household: HouseholdSchema.nullable(),
    notice: NoticeSchema.nullable(),
  }),
)

export const ChangesSchema = named(
  'Changes',
  'What has changed',
  z.object({
    changes: z.array(ChangeSchema),
    seen: SeqSchema.describe('Give this number as after next time'),
    more: z.boolean().describe('There are more. Ask again at once'),
    start_over: z.boolean().describe('The number was too old, so read every list and pantry again'),
  }),
)

export const WrittenSchema = named(
  'Written',
  'What a change did, in the same form as in get_changes. Look at kept to see if a removal was held back. If the list was deleted before the change came, the answer has list_gone and nothing was done, and whoever deleted the list gets a notice. An app that may only add to lists gets no objects back',
  z.object({
    changes: z.array(ChangeSchema),
    seen: SeqSchema.describe(
      'The number of the last of these changes, or 0 when there are none. Others may have changed something before it, so never read on from this number or put it in a change stamp. What the same person did before counts as seen anyway',
    ),
  }),
)

export const StreamHelloSchema = named(
  'StreamHello',
  'The first event of GET /api/events',
  z.object({
    version: z.string().describe('The version of the server'),
    seen: SeqSchema.describe('What comes after this change number is sent'),
  }),
)

export const StreamSeenSchema = named(
  'StreamSeen',
  'How far GET /api/events has come. With start_over, read every list and pantry again',
  z.object({ seen: SeqSchema }),
)

export const ListPresenceSchema = named(
  'ListPresence',
  'Who has a list open now, who is ticking things off on it, and who is shopping from it',
  z.object({
    list_id: z.string(),
    here: z.array(PersonSchema),
    ticking: PersonSchema.nullable(),
    shopping: z
      .array(PersonSchema)
      .optional()
      .describe('Who has said that they are shopping. They need not have the list open'),
  }),
)

export const StreamHereSchema = named(
  'StreamHere',
  'Every list that someone has open now or is shopping from. Nobody is on the lists that are not here',
  z.object({ lists: z.array(ListPresenceSchema) }),
)
