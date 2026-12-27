import type { ConnectAnswer, Reach } from '@grotti/shared'

import { createHash } from 'node:crypto'

import type { buildApp } from '../app.ts'
import type { Someone } from './people.ts'

import { SESSION_COOKIE } from '../gateway/request.ts'

type App = ReturnType<typeof buildApp>

export const VERIFIER = 'a-verifier-that-is-long-enough-to-be-one-0123456789'

export const BACK = 'https://byggvir.example/back'

export const webHeaders = ({ token }: Someone) => ({ cookie: `${SESSION_COOKIE}=${token}` })

export const register = async (app: App, redirect_uri = BACK): Promise<string> => {
  const answer = await app.inject({
    method: 'POST',
    url: '/oauth/register',
    payload: { client_name: 'Byggvir', redirect_uris: [redirect_uri] },
  })

  return answer.json().client_id
}

export const asking = (client_id: string, more: Record<string, string> = {}): string =>
  new URLSearchParams({
    response_type: 'code',
    client_id,
    redirect_uri: BACK,
    code_challenge: createHash('sha256').update(VERIFIER).digest('base64url'),
    code_challenge_method: 'S256',
    state: 'a state',
    ...more,
  }).toString()

export const read = async (app: App, person: Someone, query: string) => {
  const answer = await app.inject({ url: `/oauth/request?${query}`, headers: webHeaders(person) })

  return answer.json<ConnectAnswer>()
}

export const NOTHING_PICKED: Reach = {
  rights: ['lists:write'],
  every_list: false,
  list_ids: [],
  every_household: false,
  household_ids: [],
}

export const decideOn = (app: App, person: Someone, query: string, reach: Partial<Reach> | null = {}) =>
  app.inject({
    method: 'POST',
    url: '/oauth/decision',
    headers: webHeaders(person),
    payload: { query, reach: reach && { ...NOTHING_PICKED, ...reach } },
  })

interface TokenAnswer {
  status: number
  access_token?: string
  refresh_token?: string
  scope?: string
  error?: string
}

export const askForTokens = async (app: App, fields: Record<string, string>): Promise<TokenAnswer> => {
  const answer = await app.inject({
    method: 'POST',
    url: '/oauth/token',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams(fields).toString(),
  })

  return { status: answer.statusCode, ...answer.json<Omit<TokenAnswer, 'status'>>() }
}

export const codeFor = async (
  app: App,
  person: Someone,
  query: string,
  reach: Partial<Reach> = {},
): Promise<string> => {
  const { url } = (await decideOn(app, person, query, reach)).json<{ url: string }>()

  return new URL(url).searchParams.get('code') ?? ''
}

export const connectApp = async (
  app: App,
  person: Someone,
  reach: Partial<Reach> = {},
  more: Record<string, string> = {},
) => {
  const client_id = await register(app)
  const code = await codeFor(app, person, asking(client_id, more), reach)
  const tokens = await askForTokens(app, {
    grant_type: 'authorization_code',
    client_id,
    code,
    code_verifier: VERIFIER,
    redirect_uri: BACK,
  })

  return { client_id, code, ...tokens }
}
