import type { Comparison, NewItem, Recipe, Written } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { hasRight, neededFor, servingsIn } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SeenList } from './access.ts'
import type { Row } from './comparing.ts'

import { refused } from '../refusal.ts'
import { householdsSeen, listSeenOrDeleted, mustHave, pantrySeen } from './access.ts'
import { compareRows } from './comparing.ts'
import { addItem, withIdsInOrder } from './list-items.ts'
import { changingList } from './lists.ts'
import { readRecipe } from './recipe-sources.ts'
import { readThings } from './things.ts'

const rowsOf = (recipe: Recipe, servings: number | undefined): Row[] => {
  const written = servingsIn(recipe)
  const times = (servings ?? written) / written

  return recipe.ingredients.map(({ id, name, note, grams_per_dl, ...amounts }) => ({
    id,
    name,
    note,
    grams_per_dl,
    needed: neededFor(amounts, times),
  }))
}

type Plain = NonNullable<ReadInputOf<'compare_ingredients'>['ingredients']>

const plainRows = (ingredients: Plain): Row[] =>
  ingredients.map(({ name, amount = null, amount_max = null, unit = null, note, grams_per_dl }, at) => ({
    id: String(at + 1),
    name,
    note: note ?? null,
    grams_per_dl: grams_per_dl ?? null,
    needed: neededFor({ amount, amount_max, unit }),
  }))

const rowsAsked = async (
  { deps, viewer }: SignedInCall,
  { source_id, recipe_id, servings, ingredients }: ReadInputOf<'compare_ingredients'>,
): Promise<Row[]> => {
  if (source_id !== undefined && recipe_id !== undefined && ingredients === undefined) {
    mustHave(viewer, 'recipes:read')

    return rowsOf(await readRecipe(deps, viewer, { source_id, recipe_id }), servings)
  }
  if (source_id !== undefined || recipe_id !== undefined || ingredients === undefined) {
    throw refused('bad_request', 'Give source_id and recipe_id, or ingredients')
  }
  if (servings !== undefined) {
    throw refused('bad_request', 'servings goes with a recipe, not with ingredients')
  }

  return plainRows(ingredients)
}

export const compareIngredients = async (
  call: SignedInCall,
  { household_id, ...asked }: ReadInputOf<'compare_ingredients'>,
): Promise<() => Comparison> => {
  const { db } = call.deps
  pantrySeen(db, call.viewer, household_id, 'pantry:read')
  const rows = await rowsAsked(call, { household_id, ...asked })

  return () => compareRows(db, pantrySeen(db, call.viewer, household_id, 'pantry:read').household.id, rows)
}

type ToAdd = Pick<NewItem, 'name' | 'amount' | 'unit' | 'thing_id'>

const asWhole = ({ name, needed }: Pick<Row, 'name' | 'needed'>): ToAdd => ({
  name,
  amount: needed?.amount,
  unit: needed?.unit ?? undefined,
})

const sees = (db: Database, viewer: Viewer, household_id: string): boolean =>
  hasRight(viewer.rights, 'pantry:read') &&
  householdsSeen(db, viewer).some(({ household }) => household.id === household_id)

const whatIsShort = (db: Database, household_id: string, rows: readonly Row[], ids?: readonly string[]) => {
  const { ingredients } = compareRows(db, household_id, rows)
  const names = new Map(
    readThings(
      db,
      ingredients.flatMap(({ thing_id }) => thing_id ?? []),
    ).map(({ id, name }) => [id, name]),
  )

  return ingredients
    .filter(({ id, state }) => ids?.includes(id) ?? (state === 'short' || state === 'missing'))
    .map(({ name, needed, thing_id, to_buy }): ToAdd => {
      const amounts = asWhole({ name, needed: to_buy ?? needed })

      return thing_id === null ? amounts : { ...amounts, thing_id, name: names.get(thing_id) ?? name }
    })
}

const whatToAdd = (
  { deps: { db }, viewer }: SignedInCall,
  { list: { household_id }, seen_as }: SeenList,
  rows: readonly Row[],
  ids: readonly string[] | undefined,
): ToAdd[] => {
  if (ids?.some((id) => !rows.some((row) => row.id === id)) === true) {
    throw refused('conflict', 'The recipe has changed since it was read')
  }
  const picked = ids === undefined ? rows : rows.filter(({ id }) => ids.includes(id))
  if (household_id === null || seen_as === 'guest') return picked.map(asWhole)
  if (ids === undefined) pantrySeen(db, viewer, household_id, 'pantry:read')

  return sees(db, viewer, household_id) ? whatIsShort(db, household_id, rows, ids) : picked.map(asWhole)
}

export const addRecipeToList = async (
  call: SignedInCall,
  { list_id, source_id, recipe_id, servings, ingredient_ids }: ReadInputOf<'add_recipe_to_list'>,
): Promise<() => Written> => {
  const { deps, viewer } = call
  listSeenOrDeleted(deps.db, viewer, list_id)
  const read = await readRecipe(deps, viewer, { source_id, recipe_id })
  const { title, url, is_private } = read.recipe
  const rows = rowsOf(read, servings)

  return () =>
    changingList(call, list_id, (seen) =>
      withIdsInOrder(
        whatToAdd(call, seen, rows, ingredient_ids).map((one) => ({
          ...one,
          recipe_name: title,
          recipe_url: url,
          recipe_private: is_private,
        })),
      ).map((one) => addItem(call, seen, one)),
    )
}
