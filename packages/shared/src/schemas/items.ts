import { z } from 'zod'

import { deeds } from '../deeds.ts'
import {
  AuthorSchema,
  FormerNameSchema,
  IdSchema,
  LangNameSchema,
  QuantitySchema,
  SeqSchema,
  TimeSchema,
} from './common.ts'
import { named } from './named.ts'

export const DeedSchema = named('Deed', 'What someone did', z.enum(deeds))

export const TouchSchema = named(
  'Touch',
  'The last thing one person did to an item or a thing. In the pantry also everything since the last count in each place, where a move is one in both places. Grotti uses it to notice when a removal clashes with what somebody else did',
  z.object({
    seq: SeqSchema,
    by: AuthorSchema,
    at: TimeSchema,
    did: DeedSchema,
    amount: z.number().nullable(),
    unit: z.string().nullable(),
    text: z.string().nullable().describe('The comment, or the new name'),
    place_id: z
      .string()
      .nullable()
      .describe(
        'Where, when it was counted, put in, moved or kept in one place. Empty also when that was without a place',
      ),
  }),
)

export const RemovalSchema = named(
  'Removal',
  'Who took something away, and the last change number they had seen',
  z.object({
    seq: SeqSchema,
    seen: SeqSchema,
    by: AuthorSchema,
    at: TimeSchema,
    did: DeedSchema,
    place_id: z
      .string()
      .nullable()
      .describe('The place where a thing was used up. Empty when it was removed altogether'),
  }),
)

export const KeptSchema = named(
  'Kept',
  'Somebody took this away while others changed it, so it is still here until someone chooses to keep or remove it',
  z.object({ removal: RemovalSchema, because: z.array(TouchSchema) }),
)

export const CommentSchema = named(
  'Comment',
  'What someone wrote on an item or a thing',
  z.object({ id: z.string(), seq: SeqSchema, by: AuthorSchema, at: TimeSchema, text: z.string() }),
)

export const TickSchema = named(
  'Tick',
  'Who ticked an item off or left it for next time, and when',
  z.object({ seq: SeqSchema, by: AuthorSchema, at: TimeSchema }),
)

export const ItemPartKindSchema = named(
  'ItemPartKind',
  'added: someone put it there. total: someone wrote the whole amount by hand. recipe: from a recipe. need: another app keeps it up to date',
  z.enum(['added', 'total', 'recipe', 'need']),
)

export const ItemPartSchema = named(
  'ItemPart',
  'One reason why an item is on the list',
  z.object({
    id: z.string(),
    seq: SeqSchema,
    kind: ItemPartKindSchema,
    by: AuthorSchema,
    at: TimeSchema,
    amount: z.number().nullable(),
    unit: z.string().nullable(),
    label: z.string().nullable().describe('The name of the recipe, or what the other app needs it for'),
    url: z.string().nullable().describe('Where the recipe is. Left empty when it is private to someone else'),
  }),
)

export const BoughtSchema = named(
  'Bought',
  'What has been bought of something that another app needs. It stays when the item is cleared, so that it is not bought again. Nothing is noted here when it is put in the pantry with an amount that counts for what is needed, since it is then at home',
  z.object({
    by: AuthorSchema,
    at: TimeSchema,
    amount: z
      .number()
      .nullable()
      .describe('Empty when nobody knew how much was needed. It then covers all of it'),
    unit: z.string().nullable(),
  }),
)

const removals = z
  .array(RemovalSchema)
  .describe('Every removal that nobody has settled. For merging. removed and kept show the last of them')

const written = z
  .record(z.string(), TimeSchema)
  .describe('When each field was last written, by its name. The last one written wins')

export const ItemSchema = named(
  'Item',
  'Something on a list. It is ticked off when it has ticks, and the first of them counts',
  z.object({
    id: z.string(),
    list_id: z.string(),
    seq: SeqSchema.describe('The number of its last change'),
    name: z.string().describe('As someone wrote it'),
    name_here: z
      .string()
      .optional()
      .describe(
        'What the thing is called in the language of the list. Show it instead of the name. Left out when it is the same',
      ),
    thing_id: z
      .string()
      .nullable()
      .describe(
        'What it is in the household’s pantry. Always null for guests, and for apps that may not see the pantry',
      ),
    section_id: z.string().nullable(),
    label_ids: z
      .array(z.string())
      .optional()
      .describe('The labels it is marked with. The list has their names, and the order to show them in'),
    added_by: AuthorSchema,
    added_at: TimeSchema,
    parts: z.array(ItemPartSchema),
    total: z.array(QuantitySchema).describe('The parts added up, side by side when the units do not convert'),
    bought: z.array(BoughtSchema),
    to_buy: z
      .array(QuantitySchema)
      .describe(
        'What is left to buy: the total, without what has been bought and what is at home of what another app needs. The server works it out for everyone, also those who do not see the pantry. When a change in the pantry changes it, the item gets a new seq',
      ),
    enough: z
      .boolean()
      .describe('Another app needs it, but nothing has to be bought. Shown apart, and not counted as left'),
    ticks: z.array(TickSchema),
    next_time: z
      .array(TickSchema)
      .optional()
      .describe(
        'Who left it for next time, and when. The last of them counts. It is out of the way for everyone who had started to shop before then, and is to be shown again the next time somebody starts to shop. It is still left to buy',
      ),
    comments: z.array(CommentSchema),
    kept: KeptSchema.nullable(),
    removed: RemovalSchema.nullable(),
    also_ids: z
      .array(z.string())
      .describe(
        'Ids of the same thing added by someone else at the same time. They work as ids for this one',
      ),
    touches: z.array(TouchSchema),
    removals,
    written,
  }),
)

export const stockLevels = ['plenty', 'some', 'out', 'not_counted'] as const

export const StockLevelSchema = named(
  'StockLevel',
  'plenty: nothing needs to be bought. some: there may be an amount. out: none left. not_counted: nobody knows',
  z.enum(stockLevels),
)

export const StockAddedSchema = named(
  'StockAdded',
  'What was put in, or taken out when the amount is negative, after the last count. More than there is cannot be taken out',
  z.object({
    id: z.string(),
    by: AuthorSchema,
    at: TimeSchema,
    amount: z.number().nullable(),
    unit: z.string().nullable(),
  }),
)

export const StockSchema = named(
  'Stock',
  'How much there is of a thing in one place, or without a place',
  z.object({
    place_id: z.string().nullable(),
    level: StockLevelSchema,
    amounts: z.array(QuantitySchema).describe('What there is now: the count and what was put in after it'),
    counted_amount: z.number().nullable(),
    counted_unit: z.string().nullable(),
    counted_level: StockLevelSchema,
    counted_by: AuthorSchema.nullable(),
    counted_at: TimeSchema.nullable(),
    added: z.array(StockAddedSchema),
    used_up: RemovalSchema.nullable().describe(
      'Who used it up here, when nothing has been counted or put in since. The count and what was added before it stay as they were, in case someone chooses to keep it',
    ),
    spot: z.string().describe('Where in the place, such as a box number. Empty when nobody has said'),
    spot_at: TimeSchema.nullable(),
  }),
)

export const ThingSchema = named(
  'Thing',
  'Something a household has or buys. It keeps its id when it gets a new name or is removed',
  z.object({
    id: z.string(),
    household_id: z.string(),
    seq: SeqSchema.describe('The number of its last change'),
    name: z.string(),
    other_names: z.array(z.string()),
    lang_names: z
      .array(LangNameSchema)
      .optional()
      .describe('What it is called in other languages, at most one name for each'),
    former_names: z
      .array(FormerNameSchema)
      .optional()
      .describe(
        'What it was called before in the same places. An item that was written by one of them is shown by the name that came instead',
      ),
    note: z.string(),
    section_id: z.string().nullable(),
    usual_place_id: z.string().nullable().describe('Where it was put away last time'),
    skips_pantry: z.boolean().describe('Bought but not kept in the pantry, such as soap'),
    always_at_home: z.boolean().describe('Never put on a list by a recipe'),
    grams_per_dl: z.number().nullable().describe('Turns weight into volume and back'),
    stock: z.array(StockSchema),
    comments: z.array(CommentSchema),
    kept: KeptSchema.nullable(),
    removed: RemovalSchema.nullable(),
    also_ids: z
      .array(z.string())
      .describe(
        'Ids of the same thing added by someone else at the same time, or added when it was there already. They work as ids for this one',
      ),
    touches: z.array(TouchSchema),
    removals,
    written,
  }),
)

export const NewItemSchema = named(
  'NewItem',
  'Something to put on a list. If it is there already, the amounts are added up',
  z.object({
    id: IdSchema.min(16)
      .optional()
      .describe('A new id, such as a random UUID. Made by the server if left out'),
    name: z.string().trim().min(1).max(200).describe('Only the name, without the amount'),
    amount: z.number().min(0).max(1_000_000).optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    thing_id: IdSchema.optional(),
    section_id: IdSchema.optional(),
    recipe_name: z.string().trim().min(1).max(200).optional().describe('The recipe it is for'),
    recipe_url: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .optional(),
    recipe_private: z.boolean().optional().describe('Show the recipe’s address only to whoever adds it'),
  }),
)
