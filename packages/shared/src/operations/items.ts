import { z } from 'zod'

import { AmountSchema, IdSchema, NameSchema, OptionalIdSchema, sent, UnitSchema } from '../schemas/common.ts'
import { NewItemSchema } from '../schemas/items.ts'
import { SuggestionsSchema, WrittenSchema } from '../schemas/lists.ts'
import { named } from '../schemas/named.ts'
import { PutAwaySchema } from '../schemas/pantry.ts'
import { area } from './define.ts'

const item = { list_id: IdSchema, item_id: IdSchema }

const LabelIdsSchema = z.array(IdSchema).max(100)

const NeedSchema = named(
  'Need',
  'Something another app needs on a list',
  z.object({
    key: z
      .string()
      .min(1)
      .max(200)
      .describe(
        'What the app calls this need, such as a meal and an ingredient. The same key next time is the same need, and what was bought for it still counts. A new key is a new need, which nothing has been bought for',
      ),
    name: NameSchema,
    thing_id: IdSchema.optional().describe(
      'The thing in the pantry. Without it, or when the household does not have it, the name decides',
    ),
    amount: AmountSchema.optional(),
    unit: UnitSchema.optional(),
    label: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('What it is for, such as Hummus on Thursday'),
  }),
)

export const items = area({
  suggest_things: {
    method: 'GET',
    path: '/api/lists/{list_id}/suggestions',
    about:
      'Things to add to a list, from what is on it and what the household usually buys. A guest only gets suggestions from the list itself, and an app with only some lists gets what was bought on those. What is at home needs the right pantry:read too.',
    needs: { all: ['lists:read'] },
    reads: true,
    input: z.object({
      list_id: IdSchema,
      q: z
        .string()
        .trim()
        .max(200)
        .optional()
        .describe('The start of a name. Without it, what is bought often'),
    }),
    output: SuggestionsSchema,
  },
  add_items: {
    method: 'POST',
    path: '/api/lists/{list_id}/items',
    about:
      'Put things on a list. A thing that is there already gets the amounts added up, and keeps each reason. Write the amount and the unit in their own fields: “2 dl vispgrädde” is name vispgrädde, amount 2, unit dl.',
    needs: { all: ['lists:add'] },
    reads: false,
    input: z.object({ list_id: IdSchema, items: z.array(NewItemSchema).min(1).max(200), ...sent }),
    output: WrittenSchema,
  },
  update_item: {
    method: 'PATCH',
    path: '/api/lists/{list_id}/items/{item_id}',
    about:
      'Change the name of an item, the section of the store it is in, or its labels. The section can be a new one, with section_name. The labels are those of the household, which come with the list. Labels that are not named stay as they are.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({
      ...item,
      name: NameSchema.optional(),
      section_id: OptionalIdSchema.optional().describe('An empty text: no section'),
      section_name: NameSchema.optional().describe(
        'The section by its name, instead of section_id. If the household has none with that name, it is made and comes last in the store. Making one is for those who run the household, and needs the right households:write too',
      ),
      add_labels: LabelIdsSchema.optional().describe('Ids of labels to mark it with'),
      remove_labels: LabelIdsSchema.optional().describe('Ids of labels to take off'),
      ...sent,
    }),
    output: WrittenSchema,
  },
  set_item_amount: {
    method: 'PUT',
    path: '/api/lists/{list_id}/items/{item_id}/amount',
    about:
      'Write the whole amount of an item. It replaces what was added up. The names of its recipes stay. null for amount: no amount.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ ...item, amount: AmountSchema.nullable(), unit: UnitSchema.nullable(), ...sent }),
    output: WrittenSchema,
  },
  tick_item: {
    method: 'POST',
    path: '/api/lists/{list_id}/items/{item_id}/tick',
    about: 'Tick off an item: it is in the cart.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ ...item, ...sent }),
    output: WrittenSchema,
  },
  untick_item: {
    method: 'POST',
    path: '/api/lists/{list_id}/items/{item_id}/untick',
    about: 'Put a ticked item back among what is left to buy.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ ...item, ...sent }),
    output: WrittenSchema,
  },
  put_off_item: {
    method: 'POST',
    path: '/api/lists/{list_id}/items/{item_id}/put-off',
    about:
      'Leave an item for next time: it was sold out, or it can wait. It stays on the list and is still left to buy, but it is out of the way for those who are shopping now. It is there again when somebody starts to shop the next time. Ticking it off, or adding more of it, takes that away.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ ...item, ...sent }),
    output: WrittenSchema,
  },
  bring_back_item: {
    method: 'POST',
    path: '/api/lists/{list_id}/items/{item_id}/bring-back',
    about: 'Get an item now after all, that was left for next time.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ ...item, ...sent }),
    output: WrittenSchema,
  },
  remove_item: {
    method: 'POST',
    path: '/api/lists/{list_id}/items/{item_id}/remove',
    about:
      'Take an item off a list. If somebody else changed, ticked or commented on it and the person had not seen that, it is kept with a mark, and the answer shows kept.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ ...item, ...sent }),
    output: WrittenSchema,
  },
  merge_items: {
    method: 'POST',
    path: '/api/lists/{list_id}/items/{item_id}/merge',
    about:
      'Make two items on a list one, such as Milk and Mjölk. The item keeps its name and gets the amounts, recipes, needs and comments of the other, whose id then works for it. It counts as ticked off only if both were. With in_pantry_too the household also remembers that they are the same: the names belong to one thing from then on, and if both were in the pantry, what there is of them is added up. It cannot be undone.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({
      ...item,
      other_id: IdSchema.describe('The item that goes into this one'),
      in_pantry_too: z
        .boolean()
        .optional()
        .describe(
          'Needs the right pantry:write too, and a list in a household, for one who is not a guest there. Does nothing if neither is in the pantry',
        ),
      ...sent,
    }),
    output: WrittenSchema,
  },
  resolve_kept: {
    method: 'POST',
    path: '/api/kept',
    about:
      'Choose what happens to an item or a pantry thing that was removed but kept because somebody else changed it. Give item_id, with the right lists:write, or thing_id, with pantry:write. Anyone who sees it may choose. When it was used up in one place, false empties that place.',
    needs: { one_of: ['lists:write', 'pantry:write'] },
    reads: false,
    input: z.object({
      item_id: IdSchema.optional(),
      thing_id: IdSchema.optional(),
      keep: z.boolean().describe('true: keep it. false: remove it'),
      ...sent,
    }),
    output: WrittenSchema,
  },
  clear_ticked: {
    method: 'POST',
    path: '/api/lists/{list_id}/clear',
    about: 'Take what is ticked off the list, without putting it in the pantry.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({
      list_id: IdSchema,
      item_ids: z
        .array(IdSchema)
        .max(1000)
        .optional()
        .describe(
          'Only these, so that nothing is cleared that the person did not see. Without it, all that are ticked',
        ),
      ...sent,
    }),
    output: WrittenSchema,
  },
  put_away: {
    method: 'POST',
    path: '/api/lists/{list_id}/put-away',
    about:
      'Put bought things in the household’s pantry and take them off the list. Each thing remembers its place for the next time. Give an item several times to split it between places. An item that is off the list because it was put away is refused with conflict, but when somebody else put it away while an app had no connection, it is just not counted twice. An item that was kept on the list counts as bought again. Only for a list in a household, and not for its guests.',
    needs: { all: ['lists:write', 'pantry:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema, items: z.array(PutAwaySchema).min(1).max(1000), ...sent }),
    output: WrittenSchema,
  },
  replace_needs: {
    method: 'PUT',
    path: '/api/lists/{list_id}/needs',
    about:
      'For an app that plans, such as a meal planner: send everything it needs on a list, every time something changes. It replaces what the same app sent before, and leaves what people added. What has been bought stays bought, and what is at home is taken off. What the app stops sending goes off the list, unless it is in the cart or somebody has written on it. The answer has the items that changed. Not for people, only for a connected app.',
    needs: { all: ['lists:write'] },
    reads: false,
    input: z.object({ list_id: IdSchema, needs: z.array(NeedSchema).max(2000), ...sent }),
    output: WrittenSchema,
  },
})
