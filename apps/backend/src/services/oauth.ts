import type { AskingApp, ConnectAnswer, ConnectBack, ConnectDecision, Reach, Right } from '@grotti/shared'

import { appRights, everyRightIn, hasRight, rights, usesHouseholds, usesLists } from '@grotti/shared'
import { and, desc, eq, isNull, lt, ne, or } from 'drizzle-orm'
import { createHash, createHmac } from 'node:crypto'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Client } from './oauth-clients.ts'

import { account, connection, oauthCode, spentRefresh } from '../db/schema.ts'
import { rightsOf } from '../gateway/viewer.ts'
import { refused } from '../refusal.ts'
import { digestOf, mintToken, newId } from '../tokens.ts'
import { appOptions, mustBeGivable, picksOf, savePicks } from './apps.ts'
import { spendLink } from './links.ts'
import { clientOf, isKnownClient, isSameRedirect, PHONE, siteOf } from './oauth-clients.ts'
import { settingsOf } from './settings.ts'
import { changingFeeders } from './sight.ts'

const MINUTE = 60 * 1000

const CODE_LASTS = 2 * MINUTE

const UNFINISHED_LASTS = 10 * MINUTE

const ACCESS_LASTS = 60 * MINUTE

const REFRESH_LASTS = 90 * 24 * 60 * MINUTE

const HONEST_MISTAKE = MINUTE

export const PHONE_LINK_GRANT = 'urn:grotti:phone-link'

const ASSISTANTS_START_WITH: readonly Right[] = [
  'lists:write',
  'pantry:write',
  'recipes:read',
  'households:write',
]

const NOT_SUGGESTED: readonly Right[] = ['server:write']

const phoneRights: readonly Right[] = rights.filter((right) => right !== 'people:act')

export const mcpOf = (address: string): string => `${address}/mcp`

export const resourceMetadata = (address: string, resource: string) => ({
  resource,
  authorization_servers: [address],
  bearer_methods_supported: ['header'],
  scopes_supported: ASSISTANTS_START_WITH,
  resource_name: 'Grotti',
})

export const serverMetadata = (address: string) => ({
  issuer: address,
  authorization_endpoint: `${address}/oauth/authorize`,
  token_endpoint: `${address}/oauth/token`,
  registration_endpoint: `${address}/oauth/register`,
  revocation_endpoint: `${address}/oauth/revoke`,
  scopes_supported: appRights,
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token', PHONE_LINK_GRANT],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
})

type Fields = Record<string, string | undefined>

const isOwnResource = (address: string, resource: string | undefined): boolean =>
  resource === undefined ||
  [address, mcpOf(address), `${address}/api`].includes(
    URL.canParse(resource) ? new URL(resource).href.replace(/\/$/, '') : resource,
  )

const asksFor = (scope: string | undefined): Right[] => {
  const words = (scope ?? '').split(' ').filter((word) => word !== '')

  return words.length === 0
    ? everyRightIn(ASSISTANTS_START_WITH)
    : everyRightIn(appRights.filter((right) => words.includes(right)))
}

const flawIn = (address: string, given: Fields): string | null => {
  if (given.response_type !== 'code') return 'unsupported_response_type'
  if (!/^[\w-]{43}$/.test(given.code_challenge ?? '')) return 'invalid_request'
  if (given.code_challenge_method !== 'S256') return 'invalid_request'
  if (!isOwnResource(address, given.resource)) return 'invalid_target'

  return asksFor(given.scope).length === 0 ? 'invalid_scope' : null
}

const backTo = (address: string, redirect_uri: string, values: Fields): string => {
  const url = new URL(redirect_uri)
  for (const [field, value] of Object.entries({ ...values, iss: address })) {
    if (value !== undefined) url.searchParams.set(field, value)
  }

  return url.href
}

interface Asked {
  state: 'ask'
  client: Client
  kind: 'app' | 'assistant' | 'phone'
  name: string
  redirect_uri: string
  code_challenge: string
  asks: Right[]
  back: (values: Fields) => string
}

type Checked = Asked | Exclude<ConnectAnswer, { state: 'ask' }>

type OauthDeps = Pick<Deps, 'db' | 'now' | 'ask_outside'>

const redirectFor = ({ redirect_uris }: Client, { redirect_uri }: Fields): string | undefined => {
  if (redirect_uri === undefined) return redirect_uris.length === 1 ? redirect_uris[0] : undefined

  return redirect_uris.some((uri) => isSameRedirect(uri, redirect_uri)) ? redirect_uri : undefined
}

const kindOf = ({ is_phone }: Client, { resource = '' }: Fields): Asked['kind'] => {
  if (is_phone) return 'phone'

  return /\/mcp\/?$/.test(resource) ? 'assistant' : 'app'
}

const isSwitchedOn = (db: Database, kind: Asked['kind']): boolean => {
  const { apps_on, mcp_on } = settingsOf(db)

  return kind === 'phone' || (kind === 'app' ? apps_on : mcp_on)
}

const phoneName = (given: string | undefined): string =>
  (given ?? '').replaceAll(/\p{C}/gu, '').trim().slice(0, 100) || 'Android'

const askingApp = (
  { described_by }: Client,
  kind: Asked['kind'],
  name: string,
  redirect_uri: string,
): AskingApp => ({ kind, name, address: siteOf(redirect_uri), described_by })

const check = async (deps: OauthDeps, address: string, query: string): Promise<Checked> => {
  const given: Fields = Object.fromEntries(new URLSearchParams(query))
  const client = await clientOf(deps, given.client_id ?? '')
  if (client === undefined) return { state: 'problem', problem: 'unknown_app' }

  const redirect_uri = redirectFor(client, given)
  if (redirect_uri === undefined) return { state: 'problem', problem: 'wrong_address' }

  const kind = kindOf(client, given)
  if (!isSwitchedOn(deps.db, kind)) return { state: 'problem', problem: 'switched_off' }

  const back = (values: Fields) => backTo(address, redirect_uri, { ...values, state: given.state })
  const flaw = flawIn(address, given)
  const name = client.is_phone ? phoneName(given.device_name) : client.name
  if (flaw !== null) {
    const app = askingApp(client, kind, name, redirect_uri)

    return { state: 'back', because: 'asked_wrongly', app, url: back({ error: flaw }) }
  }

  return {
    state: 'ask',
    client,
    kind,
    name,
    redirect_uri,
    code_challenge: given.code_challenge ?? '',
    asks: client.is_phone ? [...phoneRights] : asksFor(given.scope),
    back,
  }
}

const ownSession = (viewer: Viewer | null): Viewer => {
  if (viewer === null || viewer.connection !== null) throw refused('not_signed_in')

  return viewer
}

const pickedBefore = (db: Database, viewer: Viewer, client_id: string) => {
  const [last] = db
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.account_id, viewer.account.id),
        eq(connection.client_id, client_id),
        ne(connection.kind, 'phone'),
      ),
    )
    .orderBy(desc(connection.created_at))
    .limit(1)
    .all()
  if (last === undefined) return undefined

  const { every_list, every_household } = last

  return { every_list, every_household, ...picksOf(db, last.id) }
}

const onlyOne = (choices: readonly { id: string }[]): string[] =>
  choices.length === 1 ? choices.map(({ id }) => id) : []

const suggest = (db: Database, viewer: Viewer, client_id: string, asks: readonly Right[]): Reach => {
  const { lists, households } = appOptions(db, viewer)
  const before = pickedBefore(db, viewer, client_id)
  const still = (ids: string[], choices: readonly { id: string }[]) =>
    ids.filter((id) => choices.some((choice) => choice.id === id))

  return {
    rights: asks.filter((right) => !NOT_SUGGESTED.includes(right)),
    ...(usesLists(asks)
      ? {
          every_list: before?.every_list ?? false,
          list_ids: before === undefined ? onlyOne(lists) : still(before.list_ids, lists),
        }
      : { every_list: false, list_ids: [] }),
    ...(usesHouseholds(asks)
      ? {
          every_household: before?.every_household ?? false,
          household_ids: before === undefined ? onlyOne(households) : still(before.household_ids, households),
        }
      : { every_household: false, household_ids: [] }),
  }
}

export const readRequest = async (
  deps: OauthDeps,
  address: string,
  seen: Viewer | null,
  query: string,
): Promise<ConnectAnswer> => {
  const viewer = ownSession(seen)
  const checked = await check(deps, address, query)
  if (checked.state !== 'ask') return checked

  const { client, kind, name, redirect_uri } = checked
  const options = appOptions(deps.db, viewer)
  const asks = checked.asks.filter((right) => kind === 'phone' || options.rights.includes(right))
  const app = askingApp(client, kind, name, redirect_uri)
  if (asks.length === 0) {
    return { state: 'back', because: 'not_yours_to_give', app, url: checked.back({ error: 'access_denied' }) }
  }

  return {
    state: 'ask',
    app,
    person: viewer.account.name,
    asks,
    suggested: suggest(deps.db, viewer, client.id, asks),
    options,
  }
}

const forgetUnfinished = (db: Database, now: Date): void => {
  const outdated = new Date(now.getTime() - REFRESH_LASTS).toISOString()
  db.delete(oauthCode).where(lt(oauthCode.expires_at, now.toISOString())).run()
  db.delete(spentRefresh).where(lt(spentRefresh.spent_at, outdated)).run()
  db.delete(connection)
    .where(
      and(
        ne(connection.kind, 'key'),
        or(
          lt(connection.refresh_expires_at, now.toISOString()),
          and(
            isNull(connection.refresh_hash),
            lt(connection.created_at, new Date(now.getTime() - UNFINISHED_LASTS).toISOString()),
          ),
        ),
      ),
    )
    .run()
}

const EVERYTHING = { every_list: true, list_ids: [], every_household: true, household_ids: [] }

export const decide = async (
  deps: OauthDeps,
  address: string,
  seen: Viewer | null,
  { query, reach }: ConnectDecision,
): Promise<ConnectBack> => {
  const viewer = ownSession(seen)
  const checked = await check(deps, address, query)
  if (checked.state === 'problem') throw refused('bad_request', checked.problem)
  if (checked.state === 'back') return { url: checked.url }

  const { client, kind, name, redirect_uri, code_challenge, asks, back } = checked
  if (reach === null) return { url: back({ error: 'access_denied' }) }

  const given = kind === 'phone' ? { ...EVERYTHING, rights: [...phoneRights] } : reach
  if (given.rights.length === 0) throw refused('bad_request', 'Give it a right, or say no')
  if (!given.rights.every((right) => hasRight(asks, right))) {
    throw refused('bad_request', 'The app has not asked for all of this')
  }
  if (kind !== 'phone') mustBeGivable(deps.db, viewer, given)

  const { db } = deps
  const now = deps.now()
  const { token, token_hash } = mintToken()
  const id = newId()

  db.transaction(
    () => {
      changingFeeders(db, { by: null, at: now.toISOString() }, () => forgetUnfinished(db, now))
      db.insert(connection)
        .values({
          id,
          account_id: viewer.account.id,
          kind,
          client_id: client.id,
          name,
          address: client.described_by ?? siteOf(redirect_uri),
          rights: [],
          created_at: now.toISOString(),
        })
        .run()
      savePicks(db, viewer, id, given)
      db.insert(oauthCode)
        .values({
          code_hash: token_hash,
          connection_id: id,
          redirect_uri,
          code_challenge,
          expires_at: new Date(now.getTime() + CODE_LASTS).toISOString(),
        })
        .run()
    },
    { behavior: 'immediate' },
  )

  return { url: back({ code: token }) }
}

export interface Tokens {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

const madeFrom = (key: Buffer, purpose: string, token: string) => {
  const made = createHmac('sha256', key).update(`${purpose} after ${token}`).digest('base64url')

  return { token: made, token_hash: digestOf(made) }
}

const tokensAfter = (key: Buffer, refresh_token: string) => ({
  access: madeFrom(key, 'access', refresh_token),
  refresh: madeFrom(key, 'refresh', refresh_token),
})

const freshTokens = (
  now: Date,
  given: readonly Right[],
  { access, refresh } = { access: mintToken(), refresh: mintToken() },
) => {
  const after = (time: number) => new Date(now.getTime() + time).toISOString()
  const tokens: Tokens = {
    access_token: access.token,
    token_type: 'Bearer',
    expires_in: ACCESS_LASTS / 1000,
    refresh_token: refresh.token,
    scope: everyRightIn(given).join(' '),
  }

  return {
    tokens,
    saved: {
      access_hash: access.token_hash,
      access_expires_at: after(ACCESS_LASTS),
      refresh_hash: refresh.token_hash,
      refresh_expires_at: after(REFRESH_LASTS),
      renewed_at: now.toISOString(),
      renewal_used: false,
    },
  }
}

type Row = typeof connection.$inferSelect

const roleOf = (db: Database, account_id: string) => {
  const found = db.select().from(account).where(eq(account.id, account_id)).get()

  return found === undefined || found.paused_at !== null ? null : found.role
}

const endConnection = (db: Database, id: string): null => {
  db.delete(connection).where(eq(connection.id, id)).run()

  return null
}

const connectionWith = (db: Database, id: string) =>
  db.select().from(connection).where(eq(connection.id, id)).get()

const exchangeCode = ({ db, now }: Pick<Deps, 'db' | 'now'>, given: Fields): Tokens | null => {
  const at = now()
  const code_hash = digestOf(given.code ?? '')
  const code = db.select().from(oauthCode).where(eq(oauthCode.code_hash, code_hash)).get()
  const found = code && connectionWith(db, code.connection_id)
  if (code === undefined || found === undefined) return null

  const challenge = createHash('sha256')
    .update(given.code_verifier ?? '')
    .digest('base64url')
  const role = roleOf(db, found.account_id)
  const holds =
    !code.is_spent &&
    code.expires_at > at.toISOString() &&
    found.client_id === given.client_id &&
    (given.redirect_uri === undefined || given.redirect_uri === code.redirect_uri) &&
    challenge === code.code_challenge
  if (!holds || role === null) return endConnection(db, found.id)

  db.update(oauthCode).set({ is_spent: true }).where(eq(oauthCode.code_hash, code_hash)).run()
  const { tokens, saved } = freshTokens(at, rightsOf(found, role))
  db.update(connection).set(saved).where(eq(connection.id, found.id)).run()

  return tokens
}

const noteSpent = (db: Database, { id }: Row, token_hash: string | null, at: Date): void => {
  if (token_hash === null) return
  db.insert(spentRefresh).values({ token_hash, connection_id: id, spent_at: at.toISOString() }).run()
}

const endIfSpent = (db: Database, token_hash: string): null => {
  const spent = db.select().from(spentRefresh).where(eq(spentRefresh.token_hash, token_hash)).get()

  return spent === undefined ? null : endConnection(db, spent.connection_id)
}

const renew = ({ db, now, key }: Pick<Deps, 'db' | 'now' | 'key'>, given: Fields): Tokens | null => {
  const at = now()
  const refresh_token = given.refresh_token ?? ''
  const token_hash = digestOf(refresh_token)
  const found = db
    .select()
    .from(connection)
    .where(or(eq(connection.refresh_hash, token_hash), eq(connection.earlier_refresh_hash, token_hash)))
    .get()
  if (found === undefined) return endIfSpent(db, token_hash)
  const role = roleOf(db, found.account_id)
  if (role === null || found.client_id !== given.client_id) return null
  if ((found.refresh_expires_at ?? '') <= at.toISOString()) return null

  const { tokens, saved } = freshTokens(at, rightsOf(found, role), tokensAfter(key, refresh_token))
  const is_again = found.refresh_hash !== token_hash
  if (is_again && found.renewal_used) {
    const since = at.getTime() - Date.parse(found.renewed_at ?? '')

    return since > HONEST_MISTAKE ? endConnection(db, found.id) : tokens
  }

  if (!is_again) noteSpent(db, found, found.earlier_refresh_hash, at)
  db.update(connection)
    .set({ ...saved, earlier_refresh_hash: token_hash })
    .where(eq(connection.id, found.id))
    .run()

  return tokens
}

const connectPhone = ({ db, now }: Pick<Deps, 'db' | 'now'>, given: Fields): Tokens | null => {
  const at = now()
  if (given.client_id !== PHONE.id) return null
  const person = spendLink(db, given.code ?? '', 'phone', at)
  if (person === undefined) return null

  const { tokens, saved } = freshTokens(at, rightsOf({ rights: phoneRights, kind: 'phone' }, person.role))
  db.insert(connection)
    .values({
      id: newId(),
      account_id: person.id,
      kind: 'phone',
      client_id: PHONE.id,
      name: phoneName(given.device_name),
      rights: [...phoneRights],
      every_list: true,
      every_household: true,
      created_at: at.toISOString(),
      ...saved,
    })
    .run()

  return tokens
}

export const giveTokens = (
  deps: Pick<Deps, 'db' | 'now' | 'key'>,
  address: string,
  given: Fields,
): Tokens | { error: string } => {
  const ways: Record<string, typeof renew> = {
    authorization_code: exchangeCode,
    refresh_token: renew,
    [PHONE_LINK_GRANT]: connectPhone,
  }
  const way = Object.hasOwn(ways, given.grant_type ?? '') ? ways[given.grant_type ?? ''] : undefined
  if (way === undefined) return { error: 'unsupported_grant_type' }
  if (!isOwnResource(address, given.resource)) return { error: 'invalid_target' }
  if (!isKnownClient(deps.db, given.client_id ?? '')) return { error: 'invalid_client' }

  const { db } = deps
  const doing = { by: null, at: deps.now().toISOString() }
  const answered = db.transaction(() => changingFeeders(db, doing, () => way(deps, given)), {
    behavior: 'immediate',
  })

  return answered ?? { error: 'invalid_grant' }
}

export const revokeToken = ({ db, now }: Pick<Deps, 'db' | 'now'>, token: string): void => {
  const token_hash = digestOf(token)
  const isMeant = and(
    ne(connection.kind, 'key'),
    or(
      eq(connection.access_hash, token_hash),
      eq(connection.refresh_hash, token_hash),
      eq(connection.earlier_refresh_hash, token_hash),
    ),
  )
  db.transaction(
    () =>
      changingFeeders(db, { by: null, at: now().toISOString() }, () =>
        db.delete(connection).where(isMeant).run(),
      ),
    { behavior: 'immediate' },
  )
}
