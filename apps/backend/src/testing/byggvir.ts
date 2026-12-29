import { createHash } from 'node:crypto'

import type { AskOutside } from '../services/outgoing.ts'

import { mintToken, newId } from '../tokens.ts'

interface MadeRow {
  food: string
  amount?: number
  amount_max?: number
  unit?: string
  note?: string
  g_per_dl?: number
}

interface MadeRecipe {
  title: string
  slug?: string
  is_public?: boolean
  servings?: number | null
  ingredients: (MadeRow | string)[]
}

const jsonIn = (body: string) => ({ status: 200, body })

const refusedWith = (status: number, error: string) => ({ status, body: JSON.stringify({ error }) })

export const makeByggvir = (address = 'https://byggvir.example.org', now = () => new Date()) => {
  const held = {
    is_down: false,
    found: undefined as object[] | undefined,
    access_seconds: 3600,
    wait: () => Promise.resolve(),
  }
  const recipes = new Map<string, object>()
  const access = new Map<string, number>()
  const refresh = new Set<string>()
  const codes = new Map<string, { client_id: string; code_challenge: string }>()
  const seen: {
    method: string
    path: string
    authorization: string | undefined
    body: string
    is_trusted: boolean
  }[] = []

  const add = ({
    title,
    slug = title.toLowerCase(),
    is_public = false,
    servings = 4,
    ingredients,
  }: MadeRecipe) => {
    const id = newId()
    const rows = ingredients.map((row) => ({
      id: newId(),
      amount: null,
      amount_max: null,
      unit: null,
      food: null,
      note: null,
      g_per_dl: null,
      ...(typeof row === 'string'
        ? { is_header: true, text: row }
        : { is_header: false, text: row.food, ...row }),
    }))
    const recipe = { id, slug, title, is_public, is_draft: false, categories: [{ name: 'Porridge' }] }
    recipes.set(id, { ...recipe, servings, servings_text: 'servings', ingredients: rows })

    return { id, ingredient_ids: rows.map((row) => row.id) }
  }

  const giveTokens = () => {
    const [{ token: access_token }, { token: refresh_token }] = [mintToken('bya_'), mintToken('byr_')]
    access.set(access_token, now().getTime() + held.access_seconds * 1000)
    refresh.add(refresh_token)

    return jsonIn(
      JSON.stringify({ access_token, refresh_token, token_type: 'Bearer', expires_in: held.access_seconds }),
    )
  }

  const exchange = (form: URLSearchParams) => {
    if (form.get('grant_type') === 'authorization_code') {
      const code = codes.get(form.get('code') ?? '')
      const proof = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url')
      codes.delete(form.get('code') ?? '')

      return code?.client_id === form.get('client_id') && code.code_challenge === proof
        ? giveTokens()
        : refusedWith(400, 'invalid_grant')
    }

    return refresh.delete(form.get('refresh_token') ?? '') ? giveTokens() : refusedWith(400, 'invalid_grant')
  }

  const read = (path: string, query: URLSearchParams, authorization: string | undefined) => {
    const token = authorization?.replace('Bearer ', '') ?? ''
    if ((access.get(token) ?? 0) <= now().getTime()) return refusedWith(401, 'not_signed_in')
    if (path === '/api/recipes') {
      const q = (query.get('q') ?? '').toLowerCase()
      const found = [...recipes.values()].filter((one) => JSON.stringify(one).toLowerCase().includes(q))

      return jsonIn(JSON.stringify({ recipes: held.found ?? found }))
    }
    const found = recipes.get(path.replace('/api/recipes/', ''))

    return found === undefined ? refusedWith(404, 'not_found') : jsonIn(JSON.stringify(found))
  }

  const answers = (url: URL, body: string, authorization: string | undefined) => {
    switch (url.pathname) {
      case '/.well-known/oauth-authorization-server':
        return jsonIn(
          JSON.stringify({
            issuer: address,
            authorization_endpoint: `${address}/oauth/authorize`,
            token_endpoint: `${address}/oauth/token`,
            registration_endpoint: `${address}/oauth/register`,
            revocation_endpoint: `${address}/oauth/revoke`,
          }),
        )
      case '/oauth/register':
        return { status: 201, body: JSON.stringify({ client_id: `byc_${newId()}` }) }
      case '/oauth/token':
        return exchange(new URLSearchParams(body))
      case '/oauth/revoke':
        refresh.delete(new URLSearchParams(body).get('token') ?? '')
        access.clear()

        return jsonIn('{}')
      default:
        return read(url.pathname, url.searchParams, authorization)
    }
  }

  const ask_outside: AskOutside = async (
    url,
    { method = 'GET', headers = {}, body = '', is_trusted = false },
  ) => {
    seen.push({ method, path: url.pathname, authorization: headers['authorization'], body, is_trusted })
    await held.wait()
    if (held.is_down || url.origin !== address) throw new Error(`${url.host} does not answer`)

    return answers(url, body, headers['authorization'])
  }

  const approve = (asked: string): string => {
    const { searchParams } = new URL(asked)
    const code = newId()
    codes.set(code, {
      client_id: searchParams.get('client_id') ?? '',
      code_challenge: searchParams.get('code_challenge') ?? '',
    })
    const answer = new URLSearchParams({ code, state: searchParams.get('state') ?? '', iss: address })

    return `/api/recipe-sources/callback?${answer.toString()}`
  }

  return { address, held, add, approve, ask_outside, seen, access, refresh }
}

export type MadeByggvir = ReturnType<typeof makeByggvir>
