import { z } from 'zod'

import {
  AmountSchema,
  IdSchema,
  NameSchema,
  NewIdSchema,
  NewLangNamesSchema,
  NoteSchema,
  QuantitySchema,
  SeqSchema,
} from './common.ts'
import { PlaceSchema, SectionSchema } from './households.ts'
import { StockLevelSchema, ThingSchema } from './items.ts'
import { named } from './named.ts'

export const PantrySchema = named(
  'Pantry',
  'Everything a household keeps track of, and where it is',
  z.object({
    household_id: z.string(),
    places: z.array(PlaceSchema),
    sections: z.array(SectionSchema),
    things: z.array(ThingSchema),
    seen: SeqSchema.describe('The last change number that this answer includes'),
  }),
)

export const ThingsSchema = named('Things', 'Best match first', z.object({ things: z.array(ThingSchema) }))

export const ThingOnListSchema = named(
  'ThingOnList',
  'A list that has the thing',
  z.object({
    list_id: z.string(),
    item_id: z.string(),
    name: z.string().describe('The name of the list'),
    total: z.array(QuantitySchema),
  }),
)

export const ThingDetailSchema = named(
  'ThingDetail',
  'A thing and the household’s lists that have it',
  z.object({ thing: ThingSchema, on_lists: z.array(ThingOnListSchema) }),
)

export const SpotSchema = z.string().trim().max(100).describe('Where in the place, such as R2')

export const NewStockSchema = named(
  'NewStock',
  'How much there is in one place',
  z.object({
    place_id: IdSchema.optional(),
    place: NameSchema.optional().describe(
      'The name of a place, instead of place_id. A new name makes a new place, for someone who runs the household. Leave out both for something without a place',
    ),
    room: NameSchema.optional().describe(
      'The room of the place, when several have the same name or it is new',
    ),
    level: StockLevelSchema.optional().describe('Counts as some if left out'),
    amount: AmountSchema.optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    spot: SpotSchema.optional(),
  }),
)

export const OtherNamesSchema = z.array(NameSchema).max(30)

export const DensitySchema = z.number().positive().max(3000)

export const NewThingSchema = named(
  'NewThing',
  'A thing to add to the pantry',
  z.object({
    id: NewIdSchema.optional(),
    name: NameSchema,
    other_names: OtherNamesSchema.optional(),
    lang_names: NewLangNamesSchema.optional(),
    note: NoteSchema.optional(),
    section_id: IdSchema.optional(),
    always_at_home: z.boolean().optional(),
    skips_pantry: z.boolean().optional(),
    grams_per_dl: DensitySchema.optional(),
    stock: z.array(NewStockSchema).max(50).optional(),
  }),
)

export const PutAwaySchema = named(
  'PutAway',
  'What to do with one ticked item',
  z.object({
    item_id: IdSchema,
    skip_pantry: z
      .boolean()
      .optional()
      .describe('Only take it off the list, and remember that this thing is not kept in the pantry'),
    place_id: IdSchema.optional().describe('Where it goes. Without it, it is kept without a place'),
    amount: AmountSchema.optional().describe('What was bought. Without it, there is some'),
    unit: z.string().trim().min(1).max(40).optional(),
    spot: SpotSchema.optional(),
  }),
)
