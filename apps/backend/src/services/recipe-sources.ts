import type { ByggvirAnswer, Recipe, RecipeSource, RecipeSummary } from '@grotti/shared'
import type { OutputOf, ReadInputOf } from '@grotti/shared/operations'

import { hasRight } from '@grotti/shared'
import { and, asc, eq } from 'drizzle-orm'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { ReadByggvir, Tokens } from './byggvir.ts'

import { recipeSource } from '../db/schema.ts'
import { refusalIn, refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import {
  askForApproval,
  askWithToken,
  byggvirIn,
  listedByggvirs,
  MOST_RECIPES,
  recipeIn,
  recipesIn,
  renewedTokens,
  takeBack,
  tokensForCode,
} from './byggvir.ts'
import { keepChallenge, readChallenge, spendChallenge } from './challenges.ts'
import { seal, unseal } from './secrets.ts'
import { settingsOf } from './settings.ts'

type Asker = Pick<Deps, 'db' | 'key' | 'now' | 'ask_outside' | 'renewals'>

type Row = typeof recipeSource.$inferSelect

export const BACK_PATH = '/api/recipe-sources/callback'

const PURPOSE = 'byggvir'

const MOST_CONNECTS = 20

const CONNECT_MINUTES = 10

const MARGIN = 60 * 1000

const asSource = ({ id, address, state, connected_at }: Row): RecipeSource => ({
  id,
  address,
  state,
  connected_at,
})

const sourcesOf = (db: Database, { account }: Viewer): Row[] =>
  db
    .select()
    .from(recipeSource)
    .where(eq(recipeSource.account_id, account.id))
    .orderBy(asc(recipeSource.connected_at), asc(recipeSource.address))
    .all()

const sourceOf = (db: Database, { account }: Viewer, id: string): Row => {
  const found = db
    .select()
    .from(recipeSource)
    .where(and(eq(recipeSource.id, id), eq(recipeSource.account_id, account.id)))
    .get()
  if (found === undefined) throw refused('not_found')

  return found
}

export const listSources = (db: Database, viewer: Viewer): OutputOf<'list_recipe_sources'> => {
  const settings = settingsOf(db)

  return {
    sources: sourcesOf(db, viewer).map(asSource),
    can_connect: settings.byggvir_on,
    any_address: settings.byggvir_any_address,
    addresses: hasRight(viewer.rights, 'account:write') ? listedByggvirs(settings) : [],
  }
}

const accessPurpose = (id: string): string => `recipe_source ${id} access`

const refreshPurpose = (id: string): string => `recipe_source ${id} refresh`

const sealedTokens = (
  { key, now }: Asker,
  id: string,
  { access_token, refresh_token, expires_in }: Tokens,
) => ({
  access_secret: seal(key, accessPurpose(id), access_token),
  refresh_secret: seal(key, refreshPurpose(id), refresh_token),
  access_expires_at: new Date(now().getTime() + expires_in * 1000).toISOString(),
  state: 'connected' as const,
})

const NO_TOKENS = {
  access_secret: null,
  refresh_secret: null,
  access_expires_at: null,
  state: 'sign_in_again' as const,
}

const refreshTokenOf = ({ key }: Asker, { id, refresh_secret }: Row): string | undefined =>
  refresh_secret === null ? undefined : unseal(key, refreshPurpose(id), refresh_secret)

const accessTokenOf = ({ key, now }: Asker, { id, access_secret, access_expires_at }: Row) =>
  access_secret === null || Date.parse(access_expires_at ?? '') <= now().getTime() + MARGIN
    ? undefined
    : unseal(key, accessPurpose(id), access_secret)

const endApproval = (deps: Asker, { address, client_id }: Row, token: string | undefined): void => {
  if (token !== undefined) void takeBack(deps, address, { token, client_id }).catch(() => undefined)
}

const FlowSchema = z.object({
  address: z.string(),
  client_id: z.string(),
  verifier: z.string(),
  is_in_app: z.boolean().default(false),
})

const flowIn = ({ key }: Pick<Deps, 'key'>, state: string, kept: string | null) =>
  FlowSchema.parse(JSON.parse(unseal(key, `${PURPOSE} ${state}`, kept ?? '') ?? ''))

export const startConnecting = async (
  deps: Deps,
  { account, connection }: Viewer,
  { address: given }: ReadInputOf<'connect_recipe_source'>,
  now: Date,
): Promise<() => OutputOf<'connect_recipe_source'>> => {
  const { db, key, attempts } = deps
  const own = settingsOf(db).address
  if (own === null) throw refused('conflict', 'The server does not know its own address yet')
  if (attempts.add(`byggvir ${account.id}`, CONNECT_MINUTES) > MOST_CONNECTS) throw refused('too_many')

  const address = byggvirIn(given)
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  const { client_id, url } = await askForApproval(deps, address, {
    back: `${own}${BACK_PATH}`,
    state,
    verifier,
  })

  return () => {
    const flow = { address, client_id, verifier, is_in_app: connection !== null }
    const kept = seal(key, `${PURPOSE} ${state}`, JSON.stringify(flow))
    keepChallenge(db, { challenge: state, purpose: PURPOSE, account_id: account.id, kept }, now)

    return { url }
  }
}

const saveSource = (
  deps: Asker,
  { account_id, address, client_id }: Pick<Row, 'account_id' | 'address' | 'client_id'>,
  tokens: Tokens,
  now: Date,
): void => {
  const { db } = deps
  const known = db
    .select()
    .from(recipeSource)
    .where(and(eq(recipeSource.account_id, account_id), eq(recipeSource.address, address)))
    .get()
  const id = known?.id ?? newId()
  const held = { client_id, connected_at: now.toISOString(), ...sealedTokens(deps, id, tokens) }
  db.insert(recipeSource)
    .values({ id, account_id, address, ...held })
    .onConflictDoUpdate({ target: recipeSource.id, set: held })
    .run()
  if (known !== undefined) endApproval(deps, known, refreshTokenOf(deps, known))
}

/** When nobody knows where it was started any more, someone who is not signed in here has most likely come from the app. */
export const isFinishedInApp = (deps: Deps, state: string, is_signed_in: boolean, now: Date): boolean => {
  const started = readChallenge(deps.db, state, PURPOSE, now)

  return started === undefined ? !is_signed_in : flowIn(deps, state, started.kept).is_in_app
}

export const finishConnecting = async (
  deps: Deps,
  { state, code, iss, error }: ReadInputOf<'finish_recipe_source'>,
  signed_in_id: string | null,
  now: Date,
): Promise<{ answer: ByggvirAnswer; failure?: unknown }> => {
  const { db } = deps
  const spent = spendChallenge(db, state, PURPOSE, now)
  if (spent === undefined) return { answer: 'too_late' }
  if (spent.account_id === null || spent.account_id !== signed_in_id) return { answer: 'other_person' }
  if (error === 'access_denied') return { answer: 'said_no' }

  try {
    const { address, client_id, verifier } = flowIn(deps, state, spent.kept)
    if (code === undefined) throw new Error(`Byggvir sent ${error ?? 'no code'}`)
    if (iss === undefined || byggvirIn(iss) !== address) throw new Error('Another server answered')

    const redirect_uri = `${settingsOf(db).address ?? ''}${BACK_PATH}`
    const form = { code, code_verifier: verifier, client_id, redirect_uri }
    const tokens = await tokensForCode(deps, address, form)
    saveSource(deps, { account_id: spent.account_id, address, client_id }, tokens, now)

    return { answer: 'connected' }
  } catch (failure) {
    return { answer: 'failed', failure }
  }
}

export const disconnectSource = (deps: Deps, viewer: Viewer, source_id: string): { done: true } => {
  const { db } = deps
  const found = sourceOf(db, viewer, source_id)
  db.delete(recipeSource).where(eq(recipeSource.id, found.id)).run()
  endApproval(deps, found, refreshTokenOf(deps, found))

  return { done: true }
}

const signInAgain = () => refused('conflict', 'Connect this Byggvir again. It no longer lets Grotti in')

const isAsItWas = ({ id, refresh_secret }: Row) =>
  and(eq(recipeSource.id, id), eq(recipeSource.refresh_secret, refresh_secret ?? ''))

const renew = async (deps: Asker, before: Row): Promise<void> => {
  const { db } = deps
  const { id, address, client_id } = before
  const refresh_token = refreshTokenOf(deps, before)
  const tokens =
    refresh_token === undefined
      ? ('not_approved' as const)
      : await renewedTokens(deps, address, { refresh_token, client_id })
  const held = tokens === 'not_approved' ? NO_TOKENS : sealedTokens(deps, id, tokens)
  const { changes } = db.update(recipeSource).set(held).where(isAsItWas(before)).run()
  if (changes === 0 && tokens !== 'not_approved') endApproval(deps, before, tokens.refresh_token)
}

const tokenFor = async (deps: Asker, viewer: Viewer, id: string, tried?: string): Promise<string> => {
  const row = sourceOf(deps.db, viewer, id)
  if (row.state === 'sign_in_again') throw signInAgain()
  const held = accessTokenOf(deps, row)
  if (held !== undefined && held !== tried) return held

  await deps.renewals(id, () => renew(deps, row))
  const renewed = accessTokenOf(deps, sourceOf(deps.db, viewer, id))
  if (renewed === undefined) throw signInAgain()

  return renewed
}

const readerOf =
  (deps: Asker, viewer: Viewer, { id, address }: Row): ReadByggvir =>
  async (path) => {
    const token = await tokenFor(deps, viewer, id)
    const answer = await askWithToken(deps, address, path, token)
    if (answer.status !== 401) return answer

    return askWithToken(deps, address, path, await tokenFor(deps, viewer, id, token))
  }

export const readRecipe = (
  deps: Asker,
  viewer: Viewer,
  { source_id, recipe_id }: { source_id: string; recipe_id: string },
): Promise<Recipe> => {
  const source = sourceOf(deps.db, viewer, source_id)

  return recipeIn(source, recipe_id, readerOf(deps, viewer, source))
}

const byTitle = (one: RecipeSummary, other: RecipeSummary): number =>
  one.title.localeCompare(other.title, 'sv')

export const searchRecipes = async (
  deps: Asker,
  viewer: Viewer,
  { q, source_id, limit = MOST_RECIPES }: ReadInputOf<'search_recipes'>,
): Promise<OutputOf<'search_recipes'>> => {
  const { db } = deps
  const sources = source_id === undefined ? sourcesOf(db, viewer) : [sourceOf(db, viewer, source_id)]
  const failures: { id: string; failure: unknown }[] = []
  const read = await Promise.all(
    sources.map((source) =>
      recipesIn(source, { q, limit }, readerOf(deps, viewer, source)).catch((failure: unknown) => {
        if (refusalIn(failure) === undefined) throw failure
        failures.push({ id: source.id, failure })

        return []
      }),
    ),
  )
  const [first] = failures
  if (first !== undefined && failures.length === sources.length) throw first.failure
  const recipes = read.flat()

  return {
    recipes: (sources.length > 1 ? recipes.toSorted(byTitle) : recipes).slice(0, limit),
    unanswered: failures.map(({ id }) => id),
  }
}
