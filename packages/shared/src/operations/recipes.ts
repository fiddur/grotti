import { z } from 'zod'

import { MOST_SERVINGS } from '../recipes.ts'
import { DoneSchema, IdSchema, sent } from '../schemas/common.ts'
import { WrittenSchema } from '../schemas/lists.ts'
import {
  ApprovalSchema,
  ComparisonSchema,
  FinishedRecipeSourceSchema,
  IngredientSchema,
  RecipeSchema,
  RecipeSourcesSchema,
  RecipesSchema,
} from '../schemas/recipes.ts'
import { area } from './define.ts'

const servings = z
  .number()
  .positive()
  .max(MOST_SERVINGS)
  .optional()
  .describe(
    'Without it, what the recipe is written for. For a recipe that does not say, 2 is twice what it is written for',
  )

export const recipes = area({
  list_recipe_sources: {
    method: 'GET',
    path: '/api/recipe-sources',
    about: 'The Byggvir servers that the person has connected.',
    needs: { all: ['recipes:read'] },
    reads: true,
    input: z.object({}),
    output: RecipeSourcesSchema,
  },
  connect_recipe_source: {
    method: 'POST',
    path: '/api/recipe-sources',
    about:
      'Start connecting a Byggvir. The answer has the address where the person signs in there and says yes. When it was started in the browser, it has to be opened in the same one. When it was started in the app, the browser leads back to the app, which then sends finish_recipe_source.',
    needs: { all: ['account:write'] },
    reads: false,
    asks_others: true,
    input: z.object({ address: z.url({ protocol: /^https?$/ }).max(300) }),
    output: ApprovalSchema,
  },
  finish_recipe_source: {
    method: 'POST',
    path: '/api/recipe-sources/finish',
    about: 'Finish connecting a Byggvir that was started in the app, with what the browser came back with.',
    needs: { all: ['account:write'] },
    reads: false,
    asks_others: true,
    input: z.object({
      state: z.string().max(200),
      code: z.string().max(2000).optional(),
      iss: z.string().max(300).optional(),
      error: z.string().max(200).optional(),
    }),
    output: FinishedRecipeSourceSchema,
  },
  disconnect_recipe_source: {
    method: 'DELETE',
    path: '/api/recipe-sources/{source_id}',
    about: 'Stop reading recipes from a Byggvir.',
    needs: { all: ['account:write'] },
    reads: false,
    asks_others: true,
    input: z.object({ source_id: IdSchema }),
    output: DoneSchema,
  },
  search_recipes: {
    method: 'GET',
    path: '/api/recipes',
    about: 'Find recipes in the person’s Byggvirs, private ones too.',
    needs: { all: ['recipes:read'] },
    reads: true,
    asks_others: true,
    input: z.object({
      q: z.string().trim().max(200).optional(),
      source_id: IdSchema.optional(),
      limit: z.int().min(1).max(200).optional(),
    }),
    output: RecipesSchema,
  },
  get_recipe: {
    method: 'GET',
    path: '/api/recipe-sources/{source_id}/recipes/{recipe_id}',
    about: 'One recipe with its ingredients.',
    needs: { all: ['recipes:read'] },
    reads: true,
    asks_others: true,
    input: z.object({ source_id: IdSchema, recipe_id: IdSchema }),
    output: RecipeSchema,
  },
  compare_ingredients: {
    method: 'POST',
    path: '/api/households/{household_id}/compare',
    about:
      'See what a recipe needs that is not at home. Give source_id and recipe_id for a recipe in Byggvir, which needs the right recipes:read too, or ingredients for a recipe from anywhere, already for the servings that are wanted.',
    needs: { all: ['pantry:read'] },
    reads: true,
    asks_others: true,
    input: z.object({
      household_id: IdSchema,
      source_id: IdSchema.optional(),
      recipe_id: IdSchema.optional(),
      servings,
      ingredients: z.array(IngredientSchema).max(300).optional(),
    }),
    output: ComparisonSchema,
  },
  add_recipe_to_list: {
    method: 'POST',
    path: '/api/lists/{list_id}/recipes',
    about:
      'Put what a Byggvir recipe needs on a list, with the recipe’s name on each thing. Without ingredient_ids, only what is short or not at home, which needs the right pantry:read too. On a list outside a household, or for a guest on the list, everything. What is partly at home is added with what is short, for those who see the pantry.',
    needs: { all: ['lists:add', 'recipes:read'] },
    reads: false,
    asks_others: true,
    input: z.object({
      list_id: IdSchema,
      source_id: IdSchema,
      recipe_id: IdSchema,
      servings,
      ingredient_ids: z.array(IdSchema).max(300).optional(),
      ...sent,
    }),
    output: WrittenSchema,
  },
})
