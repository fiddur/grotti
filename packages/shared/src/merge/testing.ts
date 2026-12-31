import { z } from 'zod'

import {
  AuthorSchema,
  ItemPartSchema,
  LangNameSchema,
  QuantitySchema,
  StockLevelSchema,
  TimeSchema,
} from '../schemas/index.ts'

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
    add_labels: z.array(z.string()).optional(),
    remove_labels: z.array(z.string()).optional(),
  }),
  z.strictObject({ did: z.enum(['ticked', 'unticked', 'kept', 'removed', 'cleared', 'put_away']) }),
  z.strictObject({ did: z.enum(['put_off', 'brought_back']) }),
  commented,
  commentDeleted,
  z.strictObject({
    did: z.literal('needs'),
    parts: z.array(ItemPartSchema),
    drops: z.array(z.string()),
    needs_more: z.boolean(),
  }),
  z.strictObject({ did: z.literal('not_needed') }),
])

const langNames = z.array(LangNameSchema)

const ThingDeedSchema = z.discriminatedUnion('did', [
  z.strictObject({
    did: z.literal('added'),
    id: z.string(),
    name: z.string(),
    details: z.strictObject({
      other_names: z.array(z.string()).optional(),
      lang_names: langNames.optional(),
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
      other_names: z.array(z.string()).optional(),
      lang_names: langNames.optional(),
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
    spot: z.string().optional(),
  }),
  z.strictObject({ did: z.literal('spot'), place_id: place, spot: z.string() }),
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

const some = {
  things: z.record(
    z.string(),
    z.strictObject({
      name: z.string(),
      other_names: z.array(z.string()).optional(),
      lang_names: langNames.optional(),
      also_ids: z.array(z.string()).optional(),
      removed: z.strictObject(made).optional(),
    }),
  ),
  same: z.string().nullable(),
}

export const SameThingCasesSchema = z.strictObject({
  people: z.record(z.string(), AuthorSchema),
  adding: z.array(
    z.strictObject({
      about: z.string(),
      ...made,
      ...some,
      added: z.strictObject({
        id: z.string(),
        name: z.string(),
        other_names: z.array(z.string()),
        lang_names: langNames.optional(),
      }),
    }),
  ),
  putting_away: z.array(
    z.strictObject({
      about: z.string(),
      ...made,
      ...some,
      item: z.strictObject({ id: z.string(), thing_id: z.string().nullable(), name: z.string() }),
    }),
  ),
})

export const EmojiCasesSchema = z.strictObject({
  suggested: z.array(z.string()),
  written: z.array(
    z.strictObject({
      about: z.string(),
      before: z.string().nullable(),
      written: z.string(),
      emoji: z.string().nullable(),
    }),
  ),
})

export const SpotCasesSchema = z.array(
  z.strictObject({
    about: z.string(),
    written: z.array(z.string()),
    spots: z.array(z.string()),
    holding: z.record(z.string(), z.array(z.string())),
  }),
)

export const PutAwayCasesSchema = z.array(
  z.strictObject({
    about: z.string(),
    removals: z.array(
      z.strictObject({ did: z.enum(['removed', 'cleared', 'put_away']), at: TimeSchema, seq: z.int() }),
    ),
    ticks: z.array(TimeSchema),
    at: TimeSchema,
    seen: z.int(),
    off_the_list: z.boolean(),
    already: z.boolean(),
  }),
)

const PartsSchema = z.array(z.strictObject({ id: z.string(), kind: ItemPartSchema.shape.kind, ...amount }))

export const JoinedCasesSchema = z.array(
  z.strictObject({
    about: z.string(),
    one: PartsSchema,
    other: PartsSchema,
    at_home: z.array(QuantitySchema),
    parts: z.array(z.string()),
    to_buy: z.array(QuantitySchema),
  }),
)

export const ThingCasesSchema = casesOf(z.strictObject({ ...made, deed: ThingDeedSchema }), {
  thing: z.record(z.string(), z.unknown()),
})

export const NameCasesSchema = z.array(
  z.strictObject({
    about: z.string(),
    lang: z.string(),
    name: z.string(),
    lang_names: z.array(z.strictObject({ lang: z.string(), name: z.string() })),
    other_names: z.array(z.string()).optional(),
    former_names: z.array(z.strictObject({ lang: z.string().optional(), name: z.string() })).optional(),
    written: z.string(),
    shown: z.string(),
  }),
)
