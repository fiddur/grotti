import type { Recipe, RecipeSummary } from '@grotti/shared'

import { IdSchema } from '@grotti/shared/schemas'
import { createHash } from 'node:crypto'
import { z } from 'zod'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Asking, OutsideAnswer } from './outgoing.ts'
import type { Settings } from './settings.ts'

import { refused } from '../refusal.ts'
import { settingsOf } from './settings.ts'

type Asker = Pick<Deps, 'db' | 'ask_outside'>

const PATIENCE = 10_000

const SMALL = 100_000

const LARGE = 10_000_000

const SCOPE = 'recipes:read'

export const byggvirIn = (address: string): string => {
  const { origin, username, password } = new URL(address)
  if (username !== '' || password !== '') throw refused('bad_request', 'Leave out the name and the password')

  return origin
}

export const listedByggvirs = ({ byggvir_addresses }: Settings): string[] => [
  ...new Set(byggvir_addresses.map((address) => new URL(address).origin)),
]

const isTrusted = (db: Database, address: string, is_leaving: boolean): boolean => {
  const settings = settingsOf(db)
  if (!settings.byggvir_on && !is_leaving) throw refused('conflict', 'Byggvir is turned off on this server')
  if (listedByggvirs(settings).includes(address)) return true
  if (is_leaving) return false
  if (!settings.byggvir_any_address || !address.startsWith('https:')) {
    throw refused('not_allowed', 'The superadmin has not listed this Byggvir')
  }

  return false
}

export const failedToAnswer = (cause: unknown) =>
  Object.assign(refused('other_server_failed', 'Byggvir does not answer as it should'), { cause })

const ask = async (
  { db, ask_outside }: Asker,
  address: string,
  path: string,
  { is_leaving = false, ...asking }: Partial<Asking> & { is_leaving?: boolean } = {},
): Promise<OutsideAnswer> => {
  const is_trusted = isTrusted(db, address, is_leaving)

  return ask_outside(new URL(path, address), {
    limit: SMALL,
    patience: PATIENCE,
    ...asking,
    is_trusted,
  }).catch((failure: unknown) => {
    throw failedToAnswer(failure)
  })
}

const read = <Schema extends z.ZodType>(
  schema: Schema,
  { status, body }: OutsideAnswer,
): z.output<Schema> => {
  if (status !== 200 && status !== 201) throw failedToAnswer(new Error(`It answered ${status}`))
  try {
    return schema.parse(JSON.parse(body))
  } catch (failure) {
    throw failedToAnswer(failure)
  }
}

const ServerSchema = z.object({
  issuer: z.url(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  registration_endpoint: z.url(),
  revocation_endpoint: z.url(),
})

type AuthorizationServer = z.output<typeof ServerSchema>

const authorizationServer = async (
  deps: Asker,
  address: string,
  is_leaving = false,
): Promise<AuthorizationServer> => {
  const { issuer, ...endpoints } = read(
    ServerSchema,
    await ask(deps, address, '/.well-known/oauth-authorization-server', { is_leaving }),
  )
  if (![issuer, ...Object.values(endpoints)].every((one) => new URL(one).origin === address)) {
    throw failedToAnswer(new Error(`${address} says that it is ${issuer}`))
  }

  return { issuer, ...endpoints }
}

const challengeOf = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url')

export const askForApproval = async (
  deps: Asker,
  address: string,
  { back, state, verifier }: { back: string; state: string; verifier: string },
): Promise<{ client_id: string; url: string }> => {
  const { authorization_endpoint, registration_endpoint } = await authorizationServer(deps, address)
  const { client_id } = read(
    z.object({ client_id: z.string().min(1).max(500) }),
    await ask(deps, address, registration_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'Grotti', redirect_uris: [back] }),
    }),
  )

  const url = new URL(authorization_endpoint)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id,
    redirect_uri: back,
    scope: SCOPE,
    state,
    code_challenge: challengeOf(verifier),
    code_challenge_method: 'S256',
  }).toString()

  return { client_id, url: url.href }
}

const TokensSchema = z.object({
  access_token: z.string().min(1).max(2000),
  refresh_token: z.string().min(1).max(2000),
  expires_in: z.number().positive().max(100_000_000),
})

export type Tokens = z.output<typeof TokensSchema>

const send = (
  deps: Asker,
  address: string,
  endpoint: string,
  form: Record<string, string>,
  is_leaving = false,
) =>
  ask(deps, address, endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    is_leaving,
  })

export const tokensForCode = async (
  deps: Asker,
  address: string,
  form: { code: string; code_verifier: string; client_id: string; redirect_uri: string },
): Promise<Tokens> => {
  const { token_endpoint } = await authorizationServer(deps, address)

  return read(
    TokensSchema,
    await send(deps, address, token_endpoint, { grant_type: 'authorization_code', ...form }),
  )
}

const ENDS_APPROVAL = ['invalid_grant', 'invalid_client', 'unauthorized_client']

const endsApproval = ({ status, body }: OutsideAnswer): boolean => {
  if (status !== 400 && status !== 401) return false
  try {
    const { data } = z.object({ error: z.string() }).safeParse(JSON.parse(body))

    return data !== undefined && ENDS_APPROVAL.includes(data.error)
  } catch {
    return false
  }
}

export const renewedTokens = async (
  deps: Asker,
  address: string,
  form: { refresh_token: string; client_id: string },
): Promise<Tokens | 'not_approved'> => {
  const { token_endpoint } = await authorizationServer(deps, address)
  const answer = await send(deps, address, token_endpoint, { grant_type: 'refresh_token', ...form })

  return endsApproval(answer) ? 'not_approved' : read(TokensSchema, answer)
}

export const takeBack = async (
  deps: Asker,
  address: string,
  form: { token: string; client_id: string },
): Promise<void> => {
  const { revocation_endpoint } = await authorizationServer(deps, address, true)
  await send(deps, address, revocation_endpoint, form, true)
}

const MOST = 1_000_000

const TextSchema = z
  .string()
  .nullish()
  .transform((text) => text?.replaceAll(/\s+/g, ' ').trim() ?? '')
  .transform((text) => (text === '' ? null : text))

const AmountSchema = z.number().min(0).max(MOST).nullable().catch(null)

const RowSchema = z.object({
  id: IdSchema,
  is_header: z.boolean(),
  text: TextSchema,
  amount: AmountSchema,
  amount_max: AmountSchema,
  unit: TextSchema,
  food: TextSchema,
  note: TextSchema,
  g_per_dl: z.number().positive().max(3000).nullable().catch(null),
})

const MOST_CATEGORIES = 50

const SummarySchema = z.object({
  id: IdSchema,
  slug: z.string().min(1).max(500),
  title: TextSchema,
  is_public: z.boolean(),
  is_draft: z.boolean(),
  categories: z.array(z.object({ name: z.string() })).max(MOST_CATEGORIES),
})

const MOST_ROWS = 300

const DetailSchema = SummarySchema.extend({
  servings: z.number().positive().max(MOST).nullable().catch(null),
  servings_text: TextSchema,
  ingredients: z.array(RowSchema).max(MOST_ROWS),
})

const LONGEST = { name: 200, unit: 40, note: 2000, category: 100, servings: 100 }

const shortened = (text: string, length: number): string => text.slice(0, length).trim()

interface Source {
  id: string
  address: string
}

const asSummary = (
  { id: source_id, address }: Source,
  { id, slug, title, is_public, is_draft, categories }: z.output<typeof SummarySchema>,
): RecipeSummary => ({
  id,
  source_id,
  title: shortened(title ?? slug, LONGEST.name),
  categories: categories.map(({ name }) => shortened(name, LONGEST.category)),
  is_private: !is_public || is_draft,
  url: `${address}/r/${encodeURIComponent(slug)}`,
})

type Row = z.output<typeof RowSchema>

const asIngredient = ({ id, text, amount, amount_max, unit, food, note, g_per_dl }: Row) => {
  const name = food ?? text

  return name === null
    ? []
    : [
        {
          id,
          name: shortened(name, LONGEST.name),
          amount,
          amount_max,
          unit: unit === null ? null : shortened(unit, LONGEST.unit),
          note: note === null ? null : shortened(note, LONGEST.note),
          grams_per_dl: g_per_dl,
        },
      ]
}

const asRecipe = (
  source: Source,
  { servings, servings_text, ingredients, ...recipe }: z.output<typeof DetailSchema>,
): Recipe => ({
  recipe: asSummary(source, recipe),
  servings,
  servings_text: servings_text === null ? null : shortened(servings_text, LONGEST.servings),
  ingredients: ingredients.filter(({ is_header }) => !is_header).flatMap(asIngredient),
})

export type ReadByggvir = (path: string) => Promise<OutsideAnswer>

export const askWithToken = (
  deps: Asker,
  address: string,
  path: string,
  token: string,
): Promise<OutsideAnswer> =>
  ask(deps, address, path, { limit: LARGE, headers: { authorization: `Bearer ${token}` } })

export const MOST_RECIPES = 200

export const recipesIn = async (
  source: Source,
  { q, limit }: { q?: string | undefined; limit: number },
  get: ReadByggvir,
): Promise<RecipeSummary[]> => {
  const query = new URLSearchParams({ ...(q === undefined || q === '' ? {} : { q }), limit: String(limit) })
  const { recipes } = read(
    z.object({ recipes: z.array(SummarySchema).max(MOST_RECIPES) }),
    await get(`/api/recipes?${query.toString()}`),
  )

  return recipes.map((one) => asSummary(source, one))
}

export const recipeIn = async (source: Source, recipe_id: string, get: ReadByggvir): Promise<Recipe> => {
  const answer = await get(`/api/recipes/${encodeURIComponent(recipe_id)}`)
  if (answer.status === 404) throw refused('not_found', 'The recipe is not there any more')

  return asRecipe(source, read(DetailSchema, answer))
}
