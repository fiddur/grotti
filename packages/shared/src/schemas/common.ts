import { z } from 'zod'

import { langs } from '../lang.ts'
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
    through: z.string().nullable().describe('The app it was done through, unless it was one of Grotti’s own'),
  }),
)

export const PersonSchema = named(
  'Person',
  'Someone with an account',
  z.object({ id: z.string(), name: z.string() }),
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
    made_at: TimeSchema.describe('When the person did it. A time in the future counts as now'),
    seen: SeqSchema.describe('The last change number the person had seen when they did it'),
  }),
)

export const DoneSchema = named('Done', 'It is done', z.object({ done: z.literal(true) }))

export const change = ChangeStampSchema.optional().describe(
  'Leave out when the change is sent at once. It then counts as made now, by someone who has seen everything',
)
