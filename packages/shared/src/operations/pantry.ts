import { z } from 'zod'

import {
  AmountSchema,
  IdSchema,
  NameSchema,
  NewLangNamesSchema,
  NoteSchema,
  OptionalIdSchema,
  sent,
  UnitSchema,
} from '../schemas/common.ts'
import { HouseholdSchema } from '../schemas/households.ts'
import { StockLevelSchema } from '../schemas/items.ts'
import { WrittenSchema } from '../schemas/lists.ts'
import {
  NewThingSchema,
  OtherNamesSchema,
  PantrySchema,
  SpotSchema,
  ThingDetailSchema,
  ThingsSchema,
} from '../schemas/pantry.ts'
import { area } from './define.ts'

const place = IdSchema.nullable().describe('null: without a place')

export const pantry = area({
  get_pantry: {
    method: 'GET',
    path: '/api/households/{household_id}/pantry',
    about: 'Everything a household has, how much, and where. Never for guests on a list.',
    needs: { all: ['pantry:read'] },
    reads: true,
    input: z.object({ household_id: IdSchema }),
    output: PantrySchema,
  },
  find_things: {
    method: 'GET',
    path: '/api/households/{household_id}/things',
    about: 'Find things in the pantry by name, other names, place, room or spot. Answers “where is it?”.',
    needs: { all: ['pantry:read'] },
    reads: true,
    input: z.object({
      household_id: IdSchema,
      q: z.string().trim().min(1).max(200),
      removed: z.boolean().optional().describe('Also things that have been removed from the pantry'),
    }),
    output: ThingsSchema,
  },
  get_thing: {
    method: 'GET',
    path: '/api/things/{thing_id}',
    about:
      'One thing: where it is, how much there is, its comments, and which lists have it. Also a removed one. An app sees only the lists it may read.',
    needs: { all: ['pantry:read'] },
    reads: true,
    input: z.object({ thing_id: IdSchema }),
    output: ThingDetailSchema,
  },
  add_things: {
    method: 'POST',
    path: '/api/households/{household_id}/things',
    about:
      'Add things to the pantry, one or a whole pantry at once, each with places, amounts and notes. A thing that is there already is not added again. It is the same if the name of one is any name of the other. It then gets the new places and names, the amounts count as counted now, and a note, a section or a density that it has is kept. Items on the household’s lists with one of the names belong to the thing from then on. At most 3000 amounts and 200 new places at a time. always_at_home and new places are for those who run the household, and new places need the right households:write too.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({ household_id: IdSchema, things: z.array(NewThingSchema).min(1).max(1000), ...sent }),
    output: WrittenSchema,
  },
  update_thing: {
    method: 'PATCH',
    path: '/api/things/{thing_id}',
    about:
      'Change a thing. What is left out stays as it is. The pantry shows the name, whatever language that is in. always_at_home is for those who run the household.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({
      thing_id: IdSchema,
      name: NameSchema.optional(),
      other_names: OtherNamesSchema.optional().describe('All other names. They replace the old ones'),
      lang_names: NewLangNamesSchema.optional(),
      note: NoteSchema.optional().describe('An empty text removes the note'),
      section_id: OptionalIdSchema.optional().describe('An empty text: no section'),
      skips_pantry: z.boolean().optional(),
      always_at_home: z.boolean().optional(),
      grams_per_dl: z.number().min(0).max(3000).optional().describe('0: nobody knows'),
      ...sent,
    }),
    output: WrittenSchema,
  },
  remove_thing: {
    method: 'POST',
    path: '/api/things/{thing_id}/remove',
    about:
      'Remove a thing from the pantry. It can be brought back. If somebody else changed it and the person had not seen that, it is kept with a mark.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({ thing_id: IdSchema, ...sent }),
    output: WrittenSchema,
  },
  restore_thing: {
    method: 'POST',
    path: '/api/things/{thing_id}/restore',
    about: 'Bring back a removed thing, with the same id.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({ thing_id: IdSchema, ...sent }),
    output: WrittenSchema,
  },
  merge_things: {
    method: 'POST',
    path: '/api/things/{thing_id}/merge',
    about:
      'Make two things in the pantry one, such as Milk and Mjölk. The thing keeps its name, and gets the names, notes and comments of the other, whose id then works for it. What there is of both is added up in each place. It cannot be undone.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({
      thing_id: IdSchema,
      other_id: IdSchema.describe('The thing that goes into this one'),
      ...sent,
    }),
    output: WrittenSchema,
  },
  set_stock: {
    method: 'PUT',
    path: '/api/things/{thing_id}/stock',
    about:
      'Say how much there is of a thing in one place. Counts as counted by the person, now. With only a spot, it says where in the place the thing is, and what was counted stays as it was.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({
      thing_id: IdSchema,
      place_id: place,
      level: StockLevelSchema.describe(
        'plenty: nothing needs to be bought. some: an amount may be given. out: none left. not_counted: nobody knows. Leave it out to change only the spot',
      ).optional(),
      amount: AmountSchema.optional(),
      unit: UnitSchema.optional(),
      spot: SpotSchema.optional(),
      ...sent,
    }),
    output: WrittenSchema,
  },
  move_stock: {
    method: 'POST',
    path: '/api/things/{thing_id}/move',
    about: 'Move some of a thing to another place, or everything if no amount is given.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({
      thing_id: IdSchema,
      from_place_id: place,
      to_place_id: place,
      amount: AmountSchema.optional(),
      unit: UnitSchema.optional(),
      spot: SpotSchema.optional().describe('Where in the new place, such as R2'),
      ...sent,
    }),
    output: WrittenSchema,
  },
  use_up: {
    method: 'POST',
    path: '/api/things/{thing_id}/use-up',
    about:
      'Mark a thing as used up in one place. If somebody else changed it and the person had not seen that, it is kept with a mark.',
    needs: { all: ['pantry:write'] },
    reads: false,
    input: z.object({ thing_id: IdSchema, place_id: place, ...sent }),
    output: WrittenSchema,
  },
  add_place: {
    method: 'POST',
    path: '/api/households/{household_id}/places',
    about: 'Add a storage place, such as a shelf in a room. For those who run the household.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({
      household_id: IdSchema,
      name: NameSchema,
      room: z.string().trim().max(200).optional(),
    }),
    output: HouseholdSchema,
  },
  update_place: {
    method: 'PATCH',
    path: '/api/places/{place_id}',
    about: 'Change the name, the room or the order of a storage place. For those who run the household.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({
      place_id: IdSchema,
      name: NameSchema.optional(),
      room: z.string().trim().max(200).optional().describe('An empty text: no room'),
      position: z.int().min(0).max(10_000).optional().describe('0 is first'),
    }),
    output: HouseholdSchema,
  },
  remove_place: {
    method: 'DELETE',
    path: '/api/places/{place_id}',
    about:
      'Remove a storage place. What was there is kept in the pantry without a place. For those who run the household.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ place_id: IdSchema }),
    output: HouseholdSchema,
  },
})
