import { z } from 'zod'

import { byggvirAnswers } from '../recipes.ts'
import { AmountSchema, NameSchema, NoteSchema, QuantitySchema, TimeSchema } from './common.ts'
import { named } from './named.ts'

export const RecipeSourceStateSchema = named(
  'RecipeSourceState',
  'If Grotti can read recipes there',
  z.enum(['connected', 'sign_in_again']),
)

export const RecipeSourceSchema = named(
  'RecipeSource',
  'A Byggvir that the person has connected',
  z.object({
    id: z.string(),
    address: z.string(),
    state: RecipeSourceStateSchema,
    connected_at: TimeSchema,
  }),
)

export const ApprovalSchema = named(
  'Approval',
  'Where the person goes to say yes',
  z.object({ url: z.string() }),
)

export const RecipeSourceAnswerSchema = named(
  'RecipeSourceAnswer',
  'How it went to connect a Byggvir. too_late: it took more than ten minutes, or the answer was used before. other_person: someone else started it',
  z.enum(byggvirAnswers).exclude(['failed']),
)

export const FinishedRecipeSourceSchema = named(
  'FinishedRecipeSource',
  'What came of connecting a Byggvir',
  z.object({ answer: RecipeSourceAnswerSchema }),
)

export const RecipeSourcesSchema = named(
  'RecipeSources',
  'The Byggvirs that the person has connected, and which ones this server lets them connect',
  z.object({
    sources: z.array(RecipeSourceSchema),
    can_connect: z.boolean().describe('false: the superadmin has turned Byggvir off'),
    any_address: z.boolean().describe('Any Byggvir on the internet, not only the listed ones'),
    addresses: z
      .array(z.string())
      .describe(
        'The Byggvirs that the superadmin has listed. Empty for other apps, which cannot connect any',
      ),
  }),
)

export const RecipeSummarySchema = named(
  'RecipeSummary',
  'A recipe, without what is in it',
  z.object({
    id: z.string(),
    source_id: z.string(),
    title: z.string(),
    categories: z.array(z.string()),
    is_private: z.boolean(),
    url: z.string(),
  }),
)

export const RecipesSchema = named(
  'Recipes',
  'Recipes from the connected Byggvirs',
  z.object({
    recipes: z.array(RecipeSummarySchema),
    unanswered: z
      .array(z.string())
      .describe('The ids of the sources that could not be read now, so their recipes are missing'),
  }),
)

export const RecipeIngredientSchema = named(
  'RecipeIngredient',
  'One row of a recipe, for the servings it is written for',
  z.object({
    id: z.string(),
    name: z.string(),
    amount: z.number().nullable(),
    amount_max: z.number().nullable(),
    unit: z.string().nullable(),
    note: z.string().nullable(),
    grams_per_dl: z.number().nullable(),
  }),
)

export const RecipeSchema = named(
  'Recipe',
  'A recipe and its ingredients',
  z.object({
    recipe: RecipeSummarySchema,
    servings: z.number().nullable(),
    servings_text: z.string().nullable(),
    ingredients: z.array(RecipeIngredientSchema),
  }),
)

export const IngredientSchema = named(
  'Ingredient',
  'An ingredient from any recipe site',
  z.object({
    name: NameSchema,
    amount: AmountSchema.optional(),
    amount_max: AmountSchema.optional().describe('The most the recipe asks for. Used instead of amount'),
    unit: z.string().trim().min(1).max(40).optional(),
    note: NoteSchema.optional(),
    grams_per_dl: z.number().positive().max(3000).optional(),
  }),
)

export const EnoughSchema = named(
  'Enough',
  'enough: at home. short: less than needed. some: at home, but nobody knows how much. missing: not at home. always: always at home',
  z.enum(['enough', 'short', 'some', 'missing', 'always']),
)

export const ComparedSchema = named(
  'Compared',
  'An ingredient compared with what is at home. enough: nothing to buy. short: some of it is missing. some: it is there, but nobody has said how much. missing: not at home. always: the household always has it',
  z.object({
    id: z
      .string()
      .describe('The id of the recipe’s ingredient, or the number of the row that was sent, from 1'),
    name: z.string(),
    thing_id: z.string().nullable(),
    needed: QuantitySchema.nullable(),
    state: EnoughSchema,
    at_home: z.array(QuantitySchema),
    places: z.array(z.string()),
    to_buy: QuantitySchema.nullable().describe('What is short, or everything when it is missing'),
  }),
)

export const ComparisonSchema = named(
  'Comparison',
  'What a recipe needs, compared with one household’s pantry',
  z.object({ household_id: z.string(), ingredients: z.array(ComparedSchema) }),
)
