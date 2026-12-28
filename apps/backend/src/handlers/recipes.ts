import { operations } from '@grotti/shared/operations'

import { handle, handleAsking } from '../gateway/handler.ts'
import { failedToAnswer } from '../services/byggvir.ts'
import {
  disconnectSource,
  finishConnecting,
  listSources,
  readRecipe,
  searchRecipes,
  startConnecting,
} from '../services/recipe-sources.ts'
import { addRecipeToList, compareIngredients } from '../services/recipes.ts'

export const recipes = {
  list_recipe_sources: handle(operations.list_recipe_sources, ({ deps, viewer }) =>
    listSources(deps.db, viewer),
  ),
  connect_recipe_source: handleAsking(operations.connect_recipe_source, ({ deps, viewer, now }, input) =>
    startConnecting(deps, viewer, input, now),
  ),
  finish_recipe_source: handleAsking(
    operations.finish_recipe_source,
    async ({ deps, viewer, now }, input) => {
      const { answer, failure } = await finishConnecting(deps, input, viewer.account.id, now)
      if (answer === 'failed') throw failedToAnswer(failure)

      return () => ({ answer })
    },
  ),
  disconnect_recipe_source: handleAsking(
    operations.disconnect_recipe_source,
    async ({ deps, viewer }, { source_id }) =>
      () =>
        disconnectSource(deps, viewer, source_id),
  ),
  search_recipes: handleAsking(operations.search_recipes, async ({ deps, viewer }, input) => {
    const found = await searchRecipes(deps, viewer, input)

    return () => found
  }),
  get_recipe: handleAsking(operations.get_recipe, async ({ deps, viewer }, input) => {
    const found = await readRecipe(deps, viewer, input)

    return () => found
  }),
  compare_ingredients: handleAsking(operations.compare_ingredients, compareIngredients),
  add_recipe_to_list: handleAsking(operations.add_recipe_to_list, addRecipeToList),
}
