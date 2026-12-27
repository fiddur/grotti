import { z } from 'zod'

import { AuthorSchema, ItemPartSchema, StockLevelSchema, TimeSchema } from '../schemas/index.ts'

const amount = { amount: z.number().nullable(), unit: z.string().nullable() }
const place = z.string().nullable()

const commented = z.strictObject({ did: z.literal('commented'), comment_id: z.string(), text: z.string() })
const commentDeleted = z.strictObject({ did: z.literal('comment_deleted'), comment_id: z.string() })

const AddedSchema = z.strictObject({
  did: z.literal('added'),
  id: z.string(),
  name: z.string(),
  thing_id: z.string().nullable(),
  section_id: z.string().nullable(),
  part: z.strictObject({
    id: z.string(),
    kind: z.enum(['added', 'recipe', 'need']),
    ...amount,
    label: z.string().nullable(),
    url: z.string().nullable(),
  }),
})

const ItemDeedSchema = z.discriminatedUnion('did', [
  z.strictObject({ did: z.literal('amount'), part_id: z.string(), ...amount }),
  z.strictObject({
    did: z.literal('details'),
    name: z.string().optional(),
    section_id: z.string().nullable().optional(),
  }),
  z.strictObject({ did: z.enum(['ticked', 'unticked', 'kept', 'removed', 'cleared', 'put_away']) }),
  commented,
  commentDeleted,
  z.strictObject({
    did: z.literal('needs'),
    parts: z.array(ItemPartSchema),
    drops: z.array(z.string()),
  }),
])

const ThingDeedSchema = z.discriminatedUnion('did', [
  z.strictObject({
    did: z.literal('added'),
    id: z.string(),
    name: z.string(),
    details: z.strictObject({
      other_names: z.array(z.string()).optional(),
      note: z.string().optional(),
      section_id: z.string().nullable().optional(),
      skips_pantry: z.boolean().optional(),
      always_at_home: z.boolean().optional(),
      grams_per_dl: z.number().nullable().optional(),
    }),
  }),
  z.strictObject({
    did: z.literal('details'),
    details: z.strictObject({
      name: z.string().optional(),
      note: z.string().optional(),
      always_at_home: z.boolean().optional(),
      usual_place_id: z.string().nullable().optional(),
      grams_per_dl: z.number().nullable().optional(),
    }),
  }),
  z.strictObject({
    did: z.literal('counted'),
    place_id: place,
    level: StockLevelSchema,
    ...amount,
    spot: z.string().optional(),
  }),
  z.strictObject({
    did: z.literal('put_away'),
    place_id: place,
    added_id: z.string(),
    ...amount,
    spot: z.string().optional(),
  }),
  z.strictObject({
    did: z.literal('moved'),
    from_place_id: place,
    to_place_id: place,
    added_id: z.string(),
    ...amount,
  }),
  z.strictObject({ did: z.enum(['used_up', 'kept_there']), place_id: place }),
  commented,
  commentDeleted,
  z.strictObject({ did: z.enum(['kept', 'removed', 'restored']) }),
  z.strictObject({ did: z.literal('place_removed'), place_id: z.string(), added_id: z.string() }),
])

const made = { seq: z.int(), seen: z.int(), by: z.string(), at: TimeSchema }

const casesOf = <Change extends z.ZodType, Expected extends z.ZodRawShape>(
  change: Change,
  expected: Expected,
) =>
  z.strictObject({
    people: z.record(z.string(), AuthorSchema),
    cases: z.array(
      z.strictObject({
        about: z.string(),
        sees_pantry: z.boolean().optional(),
        changes: z.array(change),
        ...expected,
      }),
    ),
  })

export const ItemCasesSchema = casesOf(
  z.union([
    z.strictObject({ ...made, item_id: z.null(), deed: AddedSchema }),
    z.strictObject({ ...made, item_id: z.string(), deed: ItemDeedSchema }),
  ]),
  { items: z.record(z.string(), z.record(z.string(), z.unknown())) },
)

export const ThingCasesSchema = casesOf(z.strictObject({ ...made, deed: ThingDeedSchema }), {
  thing: z.record(z.string(), z.unknown()),
})
