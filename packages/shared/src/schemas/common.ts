import { z } from 'zod'

import { langChoices, langs } from '../lang.ts'
import { named } from './named.ts'

export const IdSchema = z.string().regex(/^[\w-]{1,60}$/)

export const NewIdSchema = z
  .string()
  .regex(/^[\w-]{16,60}$/)
  .describe('An id that the sender makes up, such as a random UUID, so that it is known before it is sent')

export const TimeSchema = z.iso.datetime()

export const SeqSchema = z.int().min(0).meta({ format: 'int64' })

export const NameSchema = z.string().trim().min(1).max(200)

export const NoteSchema = z.string().trim().max(2000)

export const LangSchema = named('Lang', 'A language that Grotti speaks', z.enum(langs))

export const LangChoiceSchema = named(
  'LangChoice',
  'A language that Grotti speaks. auto: none is chosen here',
  z.enum(langChoices),
)

export const LangNameSchema = named(
  'LangName',
  'What a thing is called in one language',
  z.object({ lang: LangSchema, name: z.string() }),
)

export const FormerNameSchema = named(
  'FormerName',
  'What a thing was called until somebody changed it',
  z.object({
    lang: LangSchema.optional().describe('Left out when it was the main name'),
    name: z.string(),
  }),
)

export const NewLangNameSchema = named(
  'NewLangName',
  'What a thing is called in one language',
  z.object({ lang: LangSchema, name: z.string().trim().max(200).describe('An empty text removes it') }),
)

export const NewLangNamesSchema = z
  .array(NewLangNameSchema)
  .max(20)
  .describe(
    'What it is called in other languages, one name for each. Lists that are written in a language show that name, and ICA gets the Swedish one. Languages that are left out stay as they are',
  )

export const AmountSchema = z.number().min(0).max(1_000_000)

export const UnitSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe('A unit that Grotti knows, such as g, kg, dl, l, msk, st or pkt, or any other text')

export const AuthorKindSchema = named(
  'AuthorKind',
  'person: has an account. outside_person: named by another app. app: an app by itself',
  z.enum(['person', 'outside_person', 'app']),
)

export const AuthorSchema = named(
  'Author',
  'Who did something: a person with an account, a person that another app has named, or an app by itself',
  z.object({
    id: z.string(),
    name: z.string(),
    kind: AuthorKindSchema,
    account_id: z
      .string()
      .nullable()
      .describe(
        'The id of a person with an account, the same as in get_me. One person who uses both the web and another app has two authors with the same account_id. Where it is empty, only the same id is the same person. Empty for the others, and when the account is gone',
      ),
    through: z.string().nullable().describe('The app it was done through, unless it was one of Grotti’s own'),
  }),
)

export const PictureIdSchema = z
  .string()
  .optional()
  .describe(
    'The id of their picture, which is at /api/pictures/{id}. A new picture gets a new id. Left out when they have none',
  )

export const PersonSchema = named(
  'Person',
  'Someone with an account',
  z.object({ id: z.string(), name: z.string(), picture: PictureIdSchema }),
)

export const QuantitySchema = named(
  'Quantity',
  'A number and its unit. Without a unit it is a count, such as 6 apples',
  z.object({ amount: z.number(), unit: z.string().nullable() }),
)

export const ChangeStampSchema = named(
  'ChangeStamp',
  'For apps that keep changes until they have a connection. Sending the same id again gives the first answer and changes nothing',
  z.object({
    id: NewIdSchema,
    made_at: TimeSchema.describe(
      'When the person did it, by the server’s clock. An app whose clock differs corrects it with the Date header of an answer. A time in the future counts as now',
    ),
    seen: SeqSchema.optional().describe(
      'The last change number the person had seen when they did it: seen from get_list, get_changes or /api/events, never from the answer to a change. Leave it out when the change is sent at once by an app that has not read the list. It then counts as made by someone who has seen everything',
    ),
  }),
)

export const ActingForSchema = named(
  'ActingFor',
  'A person without a Grotti account, whom the app knows',
  z.object({
    id: z.string().min(1).max(200).describe('What the app calls this person. The same id is the same person'),
    name: NameSchema.describe('Shown in Grotti, with the name of the app'),
  }),
)

export const DoneSchema = named('Done', 'It is done', z.object({ done: z.literal(true) }))

export const change = ChangeStampSchema.optional().describe(
  'Leave out when the change is sent at once. It then counts as made now, by someone who has seen everything',
)

export const sent = {
  change,
  acting_for: ActingForSchema.optional().describe(
    'Who did it, when it is not the person that the caller acts for. Needs the right people:act too',
  ),
}

export const OptionalIdSchema = z.string().regex(/^[\w-]{0,60}$/)
