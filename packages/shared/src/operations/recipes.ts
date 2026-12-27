import { z } from 'zod'

import { change, DoneSchema, IdSchema } from '../schemas/common.ts'
import { WrittenSchema } from '../schemas/lists.ts'
import {
  ComparisonSchema,
  IngredientSchema,
  RecipeSchema,
  RecipeSourcesSchema,
  RecipesSchema,
} from '../schemas/recipes.ts'
import { area } from './define.ts'

const servings = z
  .number()
  .positive()
  .max(1000)
  .optional()
  .describe('Without it, what the recipe is written for')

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
  disconnect_recipe_source: {
    method: 'DELETE',
    path: '/api/recipe-sources/{source_id}',
    about: 'Stop reading recipes from a Byggvir.',
    needs: { all: ['households:write'] },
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
      'See what a recipe needs that is not at home. Give source_id and recipe_id for a recipe in Byggvir, or ingredients for a recipe from anywhere.',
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
      'Put what a Byggvir recipe needs on a list, with the recipe’s name on each thing. Without ingredient_ids, only what is not at home. On a list outside a household, everything.',
    needs: { all: ['lists:add', 'recipes:read'] },
    reads: false,
    asks_others: true,
    input: z.object({
      list_id: IdSchema,
      source_id: IdSchema,
      recipe_id: IdSchema,
      servings,
      ingredient_ids: z.array(IdSchema).max(300).optional(),
      change,
    }),
    output: WrittenSchema,
  },
})
