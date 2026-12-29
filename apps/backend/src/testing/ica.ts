import { createHash, randomUUID } from 'node:crypto'

import type { AskOutside } from '../services/outgoing.ts'

type Fields = Record<string, unknown>

interface MadeList {
  id: number
  offlineId: string
  title: string
  commentText: string
  sortingStore: number
  latestChange: string
  rows: Fields[]
}

const ADDRESS = 'https://ims.icagruppen.se'

const SERVICE = 'https://apimgw-pub.ica.se'

const LISTS = '/sverige/digx/mobile/shoppinglistservice/v1/shoppinglists'

const ARTICLES = '/sverige/digx/mobile/shoppinglistservice/v1/articles'

const PERSON = { number: '199001019802', password: 'Långt lösenord 7' }

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fieldsIn = (value: unknown): Fields => (isFields(value) ? value : {})

const listIn = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isFields) : [])

const asAnswered = (row: Fields, leaves_out: string | null): Fields =>
  Object.fromEntries(Object.entries(row).filter(([name, value]) => value !== null && name !== leaves_out))

const page = (inside: string, status = 200) =>
  new Response(`<html><body>${inside}</body></html>`, { status, headers: { 'content-type': 'text/html' } })

const refusedWith = (status: number, error: string) => Response.json({ error }, { status })

const sentOn = (location: string, cookie?: string) =>
  new Response(null, {
    status: 302,
    headers: { location, ...(cookie === undefined ? {} : { 'set-cookie': cookie }) },
  })

const LOGIN_FORM = `<form method="post" action="/authn/authenticate/IcaCustomers">
  <input type="hidden" name="_csrf" value="a&amp;b">
  <input type="text" name="userName"><input type="password" name="password"></form>`

interface Held {
  is_in_sweden: boolean
  is_down: boolean
  first_key_seconds: number
  renewed_key_seconds: number
  makes_lists: boolean
  tells_goods: boolean
  first_id: number
  leaves_out: string | null
  refuses: string | null
  loses_answer: (() => void) | null
}

const GOODS: Record<string, number> = {
  Bananas: 5,
  Bread: 3,
  'Fresh cream': 10,
  Grötris: 9,
  Cardamom: 9,
  Milk: 10,
  'Spring onions': 5,
  Butter: 10,
  'Whipping cream': 10,
  Eggs: 10,
}

const groups = new Map(Object.entries(GOODS).map(([name, group]) => [name.toLowerCase(), group]))

const placeOf = (name: unknown): Fields => {
  const group = groups.get(String(name).toLowerCase())

  return group === undefined ? {} : { articleGroupId: group, articleGroupIdExtended: group }
}

const OTHERS = 100

const others = Array.from({ length: OTHERS }, (_, at): [string, number] => [
  `Påhittad vara ${String(at + 1)}`,
  9,
])

const goods = [...Object.entries(GOODS), ...others].map(([name, parentId], at) => ({
  id: at + 1,
  name,
  pluralName: null,
  parentId,
  parentIdExtended: parentId,
  status: 0,
  latestChange: '2026-12-01T10:00:00Z',
}))

export const makeIca = (now = () => new Date()) => {
  const held: Held = {
    is_in_sweden: true,
    is_down: false,
    first_key_seconds: 900,
    renewed_key_seconds: 308,
    makes_lists: true,
    tells_goods: true,
    first_id: 40_000_000,
    leaves_out: null,
    refuses: null,
    loses_answer: null,
  }
  const lists: MadeList[] = []
  const removed = new Set<unknown>()
  const clients = new Map<string, string>()
  const waiting = new Map<string, string>()
  const codes = new Map<string, { client_id: string; challenge: string }>()
  const access = new Map<string, number>()
  const refresh = new Map<string, string>()
  const seen: { method: string; url: string; body: string }[] = []

  const nextId = () => (held.first_id += 1)

  const add = (title: string, rows: Fields[] = []): MadeList => {
    const latestChange = '2026-12-01T10:00:00Z'
    const list = {
      id: nextId(),
      offlineId: randomUUID().toUpperCase(),
      title,
      commentText: '',
      sortingStore: 0,
      latestChange,
      rows: rows.map((row) => ({
        id: nextId(),
        offlineId: randomUUID().toUpperCase(),
        isStrikedOver: false,
        ...placeOf(row['productName']),
        internalOrder: 0,
        quantity: null,
        unit: null,
        recipes: [],
        sourceId: -1,
        latestChange,
        ...row,
      })),
    }
    lists.push(list)

    return list
  }

  const giveTokens = (client_id: string, seconds: number) => {
    const [access_token, refresh_token] = [`_0XB${randomUUID()}`, `_1XB${randomUUID()}`]
    access.set(access_token, now().getTime() + seconds * 1000)
    refresh.set(refresh_token, client_id)

    return Response.json({
      access_token,
      refresh_token,
      token_type: 'bearer',
      scope: 'openid',
      expires_in: seconds,
    })
  }

  const isClient = (authorization: string) => {
    const [client_id = '', secret] = Buffer.from(authorization.replace('Basic ', ''), 'base64')
      .toString()
      .split(':')

    return clients.has(client_id) && clients.get(client_id) === secret ? client_id : undefined
  }

  const token = (form: URLSearchParams, authorization: string) => {
    switch (form.get('grant_type')) {
      case 'client_credentials':
        return Response.json({ access_token: 'may-register', expires_in: 300, scope: 'dcr' })
      case 'authorization_code': {
        const code = codes.get(form.get('code') ?? '')
        const proof = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url')
        codes.delete(form.get('code') ?? '')
        const is_right =
          code?.challenge === proof && clients.get(code.client_id) === form.get('client_secret')

        return is_right && code !== undefined
          ? giveTokens(code.client_id, held.first_key_seconds)
          : refusedWith(400, 'invalid_grant')
      }
      default: {
        const given = form.get('refresh_token') ?? ''
        const client_id = refresh.get(given)
        if (client_id === undefined || isClient(authorization) !== client_id) {
          return refusedWith(400, 'invalid_grant')
        }
        refresh.delete(given)

        return giveTokens(client_id, held.renewed_key_seconds)
      }
    }
  }

  const authorize = (url: URL, method: string, form: URLSearchParams, cookie: string) => {
    if (method === 'GET') {
      const state = `R_${randomUUID()}`
      waiting.set(state, url.searchParams.get('code_challenge') ?? '')

      return sentOn(`/authn/authenticate/IcaCustomers?state=${state}`, `session=${state}; Path=/; Secure`)
    }
    const state = form.get('state') ?? ''
    const challenge = waiting.get(state)
    if (form.get('token') !== 'signed-in' || challenge === undefined || !cookie.includes(state)) {
      return refusedWith(400, 'invalid_request')
    }
    const code = randomUUID()
    codes.set(code, { client_id: url.searchParams.get('client_id') ?? '', challenge })

    return sentOn(`icacurity://app?code=${code}`)
  }

  const login = (method: string, form: URLSearchParams, cookie: string) => {
    if (method === 'GET') return page(LOGIN_FORM)
    const is_right =
      form.get('userName') === PERSON.number &&
      form.get('password') === PERSON.password &&
      form.get('_csrf') === 'a&b' &&
      cookie.startsWith('session=R_')

    return is_right
      ? page(`<form method="post" action="/oauth/v2/authorize"><input type="hidden" name="token"
          value="signed-in"></form>`)
      : page(`${LOGIN_FORM}<p>Felaktigt personnummer ${form.get('userName') ?? ''} eller lösenord.</p>`, 400)
  }

  const signIn = (url: URL, method: string, body: string, headers: Headers) => {
    const form = new URLSearchParams(body)
    const [cookie, authorization] = [headers.get('cookie') ?? '', headers.get('authorization') ?? '']
    switch (url.pathname) {
      case '/register': {
        const [client_id, client_secret] = [randomUUID(), randomUUID()]
        clients.set(client_id, client_secret)

        return Response.json({ client_id, client_secret, scope: 'openid' }, { status: 201 })
      }
      case '/oauth/v2/token':
        return token(form, authorization)
      case '/oauth/v2/authorize':
        return authorize(url, method, form, cookie)
      case '/authn/authenticate/IcaCustomers':
        return login(method, form, cookie)
      default:
        return new Response(null, { status: 404 })
    }
  }

  const sync = (list: MadeList, body: Fields) => {
    const is_same = (one: Fields, id: unknown) => one['offlineId'] === id
    for (const row of listIn(body['createdRows'])) {
      if (removed.has(row['offlineId']) || row['productName'] === held.refuses) continue
      if (list.rows.some((one) => is_same(one, row['offlineId']))) continue
      list.rows.push({
        ...placeOf(row['productName']),
        internalOrder: 0,
        quantity: null,
        unit: null,
        ...row,
        id: nextId(),
      })
    }
    for (const row of listIn(body['changedRows'])) {
      list.rows = list.rows.map((one) =>
        is_same(one, row['offlineId'])
          ? {
              ...row,
              id: one['id'],
              quantity: row['quantity'] ?? one['quantity'],
              unit: row['unit'] ?? one['unit'],
            }
          : one,
      )
    }
    const deleted: unknown[] = Array.isArray(body['deletedRows']) ? body['deletedRows'] : []
    for (const id of deleted) removed.add(id)
    list.rows = list.rows.filter((one) => !deleted.includes(one['offlineId']))
    list.latestChange = `${now().toISOString().slice(0, 19)}Z`
    if (held.loses_answer !== null) {
      held.loses_answer()
      held.loses_answer = null
      throw new TypeError('fetch failed')
    }

    return Response.json(answered(list))
  }

  const remove = (list: MadeList, id: string) => {
    removed.add(id)
    list.rows = list.rows.filter((one) => one['offlineId'] !== id)
  }

  const answered = ({ rows, ...list }: MadeList) => ({
    ...list,
    ...(held.leaves_out === 'rows' ? {} : { rows: rows.map((row) => asAnswered(row, held.leaves_out)) }),
  })

  const make = (body: Fields) => {
    if (!held.makes_lists) {
      return Response.json({ message: `No more lists for ${PERSON.number}` }, { status: 400 })
    }
    const list = add(String(body['title']))
    list.offlineId = String(body['offlineId'])

    return Response.json(answered(list), { status: 201 })
  }

  const service = (url: URL, method: string, body: string, authorization: string) => {
    if (!held.is_in_sweden) return new Response(null, { status: 451 })
    if ((access.get(authorization.replace('Bearer ', '')) ?? 0) <= now().getTime()) {
      return refusedWith(401, 'invalid_token')
    }
    const given = fieldsIn(body === '' ? {} : JSON.parse(body))
    if (url.pathname === ARTICLES) {
      return held.tells_goods ? Response.json({ articles: goods }) : refusedWith(404, 'not_found')
    }
    if (url.pathname === LISTS) {
      return method === 'POST' ? make(given) : Response.json({ shoppingLists: lists.map(answered) })
    }

    const [id, deed] = url.pathname.replace(`${LISTS}/`, '').split('/')
    const list = lists.find(({ offlineId }) => offlineId === id)
    if (list === undefined) return refusedWith(404, 'not_found')
    if (deed === 'sync') return sync(list, given)
    if (method === 'DELETE') {
      lists.splice(lists.indexOf(list), 1)

      return new Response(null)
    }

    return Response.json(answered(list))
  }

  const ask = async (address: string, { method = 'GET', headers, body }: RequestInit): Promise<Response> => {
    const [url, sent, given] = [new URL(address), typeof body === 'string' ? body : '', new Headers(headers)]
    seen.push({ method, url: address, body: sent })
    if (held.is_down) throw new TypeError('fetch failed')
    if (url.origin === ADDRESS) return signIn(url, method, sent, given)

    return url.origin === SERVICE
      ? service(url, method, sent, given.get('authorization') ?? '')
      : new Response(null, { status: 404 })
  }

  const ask_outside: AskOutside = async (url, { method, headers = {}, body }) => {
    const answer = await ask(url.toString(), {
      ...(method === undefined ? {} : { method }),
      headers,
      ...(body === undefined ? {} : { body }),
    })

    return {
      status: answer.status,
      body: await answer.text(),
      location: answer.headers.get('location') ?? undefined,
      cookies: answer.headers.getSetCookie(),
    }
  }

  return { ask, ask_outside, add, remove, lists, held, seen, access, refresh, person: PERSON }
}
