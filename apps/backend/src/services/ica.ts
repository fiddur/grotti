import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'

import type { Deps } from '../deps.ts'
import type { IcaRow } from './ica-rules.ts'
import type { IcaList } from './ica-sync.ts'
import type { Asking, OutsideAnswer } from './outgoing.ts'

import { refused } from '../refusal.ts'
import { rowWith } from './ica-rules.ts'
import { withoutAnswer } from './outgoing.ts'

type Asker = Pick<Deps, 'ask_outside' | 'now'>

type Fields = Record<string, string>

export const ICA_SIGN_IN = 'https://ims.icagruppen.se'

export const ICA_SERVICE = 'https://apimgw-pub.ica.se'

export const ICA_LISTS = '/sverige/digx/mobile/shoppinglistservice/v1/shoppinglists'

export const ICA_GOODS = '/sverige/digx/mobile/shoppinglistservice/v1/articles'

const AUTHORIZE = '/oauth/v2/authorize'

const TOKEN = '/oauth/v2/token'

const LOGIN = '/authn/authenticate/IcaCustomers'

const APP_ADDRESS = 'icacurity://app'

const APP_CLIENT = {
  client_id: 'ica-app-dcr-registration',
  client_secret: 'uxLHTBvZ-Z2fV-SbrHl1E-tz7vB3jQFrwAdSLlbVMMu1rxDdvJU0s8KGu9d1wLS4',
}

const ACR = 'urn:se:curity:authentication:html-form:IcaCustomers'

const PATIENCE = 20_000

const LIMIT = 8 * 1024 * 1024

const MOST_REDIRECTS = 6

export const icaFailed = (why: string, cause = new Error(why)) =>
  Object.assign(refused('other_server_failed', 'ICA does not answer as it should'), { cause })

const notInSweden = () => refused('other_server_failed', 'ICA only answers servers in Sweden')

const ask = async (
  { ask_outside }: Asker,
  url: string,
  asking: Partial<Asking> = {},
): Promise<OutsideAnswer> => {
  const to = new URL(url)
  if (![ICA_SIGN_IN, ICA_SERVICE].includes(to.origin)) throw icaFailed(`ICA pointed to ${to.host}`)
  const answer = await ask_outside(to, { limit: LIMIT, patience: PATIENCE, ...asking }).catch(
    (failure: unknown) => {
      throw icaFailed('no answer', withoutAnswer(failure))
    },
  )
  if (answer.status === 451) throw notInSweden()

  return answer
}

const isWell = ({ status }: OutsideAnswer): boolean => status >= 200 && status < 300

const read = <Schema extends z.ZodType>(
  step: string,
  schema: Schema,
  answer: OutsideAnswer,
): z.output<Schema> => {
  if (!isWell(answer)) throw icaFailed(`${step}: it answered ${String(answer.status)}`)
  try {
    return schema.parse(JSON.parse(answer.body))
  } catch {
    throw icaFailed(`${step}: the answer had another shape`)
  }
}

const formOf = (fields: Fields): Pick<Asking, 'method' | 'headers' | 'body'> => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields).toString(),
})

const jsonOf = (key: string, body: object): Pick<Asking, 'method' | 'headers' | 'body'> => ({
  method: 'POST',
  headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
})

export const personalNumberIn = (given: string, now: Date): string | undefined => {
  const digits = given.replaceAll(/[\s+-]/g, '')
  if (!/^(\d{10}|\d{12})$/.test(digits)) return undefined
  const short = digits.slice(-10)
  const sum = short
    .split('')
    .map((digit, at) => Number(digit) * (at % 2 === 0 ? 2 : 1))
    .reduce((total, product) => total + (product > 9 ? product - 9 : product), 0)
  if (sum % 10 !== 0) return undefined
  if (digits.length === 12) return digits
  const year = now.getFullYear()
  const born = Math.floor(year / 100) * 100 + Number(short.slice(0, 2))
  const century = Math.floor((born > year ? born - 100 : born) / 100) - (given.includes('+') ? 1 : 0)

  return `${String(century)}${short}`
}

const unescaped = (text: string): string =>
  text
    .replaceAll(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replaceAll(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

const attributesIn = (tag: string): Fields =>
  Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name = '', double, single]) => [
      name.toLowerCase(),
      unescaped(double ?? single ?? ''),
    ]),
  )

interface Input {
  name: string
  type: string
  value: string
}

const formsIn = (html: string): Input[][] =>
  [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gi)].map(([, inside = '']) =>
    [...inside.matchAll(/<input\b([^>]*)>/gi)].flatMap(([, tag = '']) => {
      const { name, type = 'text', value = '' } = attributesIn(tag)

      return name === undefined ? [] : [{ name, type: type.toLowerCase(), value }]
    }),
  )

const fieldsOf = (inputs: readonly Input[]): Fields =>
  Object.fromEntries(inputs.map(({ name, value }) => [name, value]))

const withCookies = (
  held: ReadonlyMap<string, string>,
  { cookies = [] }: OutsideAnswer,
): ReadonlyMap<string, string> => {
  const pairs = cookies.map((line) => {
    const [pair = '', ...rules] = line.split(';')
    const at = pair.indexOf('=')
    const value = pair.slice(at + 1).trim()
    const is_gone = value === '' || rules.some((rule) => /^\s*max-age\s*=\s*0\s*$/i.test(rule))

    return [pair.slice(0, at).trim(), is_gone ? '' : value] as const
  })

  return new Map([...held, ...pairs].filter(([, value]) => value !== ''))
}

interface Walked {
  cookies: ReadonlyMap<string, string>
  answer: OutsideAnswer
  went_to: string[]
}

const walk = async (
  deps: Asker,
  url: string,
  { cookies, form, went_to = [] }: { cookies: Walked['cookies']; form?: Fields; went_to?: string[] },
): Promise<Walked> => {
  if (went_to.length > MOST_REDIRECTS) throw icaFailed('sign-in: it kept sending on')
  const asking = form === undefined ? {} : formOf(form)
  const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ')
  const answer = await ask(deps, url, {
    ...asking,
    headers: { accept: 'text/html', ...asking.headers, ...(cookie === '' ? {} : { cookie }) },
  })
  const { status, location } = answer
  const held = withCookies(cookies, answer)
  if (status < 300 || status > 399 || location === undefined) return { cookies: held, answer, went_to }
  if (form !== undefined && status > 303) throw icaFailed(`sign-in: a form was answered ${String(status)}`)

  if (!URL.canParse(location, url)) throw icaFailed('sign-in: it sent on to something else than an address')
  const next = new URL(location, url).toString()
  const been = [...went_to, next]

  return next.startsWith(APP_ADDRESS)
    ? { cookies: held, answer, went_to: been }
    : walk(deps, next, { cookies: held, went_to: been })
}

const parameterIn = ({ went_to }: Walked, name: string): string | undefined =>
  went_to.flatMap((address) => new URL(address).searchParams.get(name) ?? []).at(0)

export const IcaKeysSchema = z.object({
  client_id: z.string(),
  client_secret: z.string(),
  access: z.string(),
  refresh: z.string(),
  ends_at: z.string(),
})

export type IcaKeys = z.output<typeof IcaKeysSchema>

const ClientSchema = z.object({
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
  scope: z.string().default('openid'),
})

type Client = z.output<typeof ClientSchema>

const TokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive().default(300),
})

const keysIn = (
  { now }: Asker,
  { client_id, client_secret }: Pick<Client, 'client_id' | 'client_secret'>,
  step: string,
  answer: OutsideAnswer,
  before?: string,
): IcaKeys => {
  const {
    access_token: access,
    refresh_token: refresh = before,
    expires_in,
  } = read(step, TokensSchema, answer)
  if (refresh === undefined) throw icaFailed(`${step}: no key to renew with`)

  return {
    client_id,
    client_secret,
    access,
    refresh,
    ends_at: new Date(now().getTime() + expires_in * 1000).toISOString(),
  }
}

const register = async (deps: Asker): Promise<Client> => {
  const boot = await ask(
    deps,
    `${ICA_SIGN_IN}${TOKEN}`,
    formOf({ ...APP_CLIENT, grant_type: 'client_credentials', scope: 'dcr', response_type: 'token' }),
  )
  const { access_token } = read('a key to register with', TokensSchema, boot)
  const made = await ask(
    deps,
    `${ICA_SIGN_IN}/register`,
    jsonOf(access_token, { software_id: 'dcr-ica-app-template' }),
  )

  return read('registering', ClientSchema, made)
}

const codeFor = async (
  deps: Asker,
  { client_id, scope }: Client,
  verifier: string,
  { personal_number, password }: { personal_number: string; password: string },
): Promise<string> => {
  const query = new URLSearchParams({
    client_id,
    scope,
    redirect_uri: APP_ADDRESS,
    response_type: 'code',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'login',
    acr: ACR,
  })
  const page = await walk(deps, `${ICA_SIGN_IN}${AUTHORIZE}?${query.toString()}`, { cookies: new Map() })
  const inputs = formsIn(page.answer.body).find((all) => all.some(({ type }) => type === 'password'))
  if (!isWell(page.answer) || inputs === undefined) throw icaFailed('the sign-in page: no form')
  const signed = await walk(deps, `${ICA_SIGN_IN}${LOGIN}`, {
    cookies: page.cookies,
    form: {
      ...fieldsOf(inputs.filter(({ type }) => type === 'hidden')),
      [inputs.find(({ name }) => /user/i.test(name))?.name ?? 'userName']: personal_number,
      [inputs.find(({ type }) => type === 'password')?.name ?? 'password']: password,
    },
  })
  const early = parameterIn(signed, 'code')
  if (early !== undefined) return early

  const pass = formsIn(signed.answer.body).find((all) =>
    all.some(({ name, value }) => name === 'token' && value !== ''),
  )
  if (pass === undefined) {
    if (signed.answer.status >= 500) throw icaFailed(`sign-in: it answered ${String(signed.answer.status)}`)
    throw refused('not_allowed', 'ICA did not let you in with this personal number and password')
  }
  const state = parameterIn(page, 'state')
  const back = new URLSearchParams({ client_id, forceAuthN: 'true', acr: ACR })
  const done = await walk(deps, `${ICA_SIGN_IN}${AUTHORIZE}?${back.toString()}`, {
    cookies: signed.cookies,
    form: { ...(state === undefined ? {} : { state }), ...fieldsOf(pass) },
  })
  const code = parameterIn(done, 'code')
  if (code === undefined) throw icaFailed('back to the app: no code')

  return code
}

export const signInToIca = async (
  deps: Asker,
  person: { personal_number: string; password: string },
): Promise<IcaKeys> => {
  const client = await register(deps)
  const verifier = randomBytes(48).toString('hex')
  const code = await codeFor(deps, client, verifier, person)
  const answer = await ask(
    deps,
    `${ICA_SIGN_IN}${TOKEN}`,
    formOf({
      ...client,
      code,
      grant_type: 'authorization_code',
      response_type: 'token',
      code_verifier: verifier,
      redirect_uri: APP_ADDRESS,
    }),
  )

  return keysIn(deps, client, 'the keys', answer)
}

const basicOf = ({ client_id, client_secret }: IcaKeys): string =>
  `Basic ${Buffer.from(`${client_id}:${client_secret}`).toString('base64')}`

export const renewIcaKeys = async (deps: Asker, keys: IcaKeys): Promise<IcaKeys | 'sign_in_again'> => {
  const form = formOf({ grant_type: 'refresh_token', refresh_token: keys.refresh })
  const answer = await ask(deps, `${ICA_SIGN_IN}${TOKEN}`, {
    ...form,
    headers: { ...form.headers, authorization: basicOf(keys) },
  })

  return answer.status === 400 || answer.status === 401
    ? 'sign_in_again'
    : keysIn(deps, keys, 'renewing', answer, keys.refresh)
}

const RowSchema = z.looseObject({
  offlineId: z.string().min(1),
  productName: z.string().nullish(),
  quantity: z.number().nullish(),
  unit: z.string().nullish(),
  isStrikedOver: z.boolean().nullish(),
  articleGroupId: z.unknown().optional(),
})

const ListSchema = z.object({
  offlineId: z.string().min(1),
  title: z.string().nullish(),
  rows: z.array(RowSchema).nullish(),
})

type RawRow = z.output<typeof RowSchema>

type RawList = z.output<typeof ListSchema>

export type AskIca = (path: string, body?: object) => Promise<OutsideAnswer>

export const askIcaWith = (
  deps: Asker,
  access: string,
  path: string,
  body?: object,
): Promise<OutsideAnswer> =>
  ask(
    deps,
    `${ICA_SERVICE}${path}`,
    body === undefined ? { headers: { authorization: `Bearer ${access}` } } : jsonOf(access, body),
  )

const stampOf = ({ now }: Asker): string => `${now().toISOString().slice(0, 19)}Z`

const idOf = (id: string): string => id.toUpperCase()

const listsIn = (answer: OutsideAnswer): RawList[] =>
  read('the lists', z.object({ shoppingLists: z.array(ListSchema) }), answer).shoppingLists

const titleOf = ({ title }: RawList): string => title?.trim() || '–'

export const listsAtIca = async (ask_ica: AskIca) =>
  listsIn(await ask_ica(ICA_LISTS)).map((list) => ({
    id: idOf(list.offlineId),
    name: titleOf(list),
    item_count: (list.rows ?? []).filter(({ isStrikedOver }) => isStrikedOver !== true).length,
  }))

export const makeListAtIca = async (deps: Asker, ask_ica: AskIca, name: string): Promise<string> => {
  const id = idOf(randomUUID())
  const answer = await ask_ica(ICA_LISTS, {
    offlineId: id,
    title: name,
    commentText: '',
    sortingStore: 0,
    rows: [],
    latestChange: stampOf(deps),
  })
  if (!isWell(answer)) throw icaFailed(`a new list: it answered ${String(answer.status)}`)

  return id
}

const asRow = ({
  offlineId,
  productName,
  quantity,
  unit,
  isStrikedOver,
  articleGroupId,
}: RawRow): IcaRow => ({
  id: idOf(offlineId),
  name: productName ?? '',
  amount: quantity ?? null,
  unit: unit ?? null,
  is_ticked: isStrikedOver ?? false,
  is_placed: typeof articleGroupId === 'number',
})

const rawOf = ({ name, amount, unit, is_ticked }: IcaRow) => ({
  productName: name,
  quantity: amount,
  unit,
  isStrikedOver: is_ticked,
})

const GoodSchema = z.object({ name: z.string().trim().min(1).max(200) })

const FEWEST_GOODS = 100
const MOST_FIELDS = 12
const LONGEST_FIELD = 40
const DEEPEST = 4
const LONGEST_SHAPE = 1000

const shapeOf = (one: unknown, deep = 0): string => {
  if (typeof one !== 'object' || one === null) return one === null ? 'null' : typeof one
  if (deep === DEEPEST) return '…'
  if (Array.isArray(one) && one.length === 0) return '[]'
  if (Array.isArray(one)) return `${String(one.length)} × ${shapeOf(one[0], deep + 1)}`
  const every = Object.entries(one)
  const fields = every
    .slice(0, MOST_FIELDS)
    .map(([field, value]) => `${field.slice(0, LONGEST_FIELD)}: ${shapeOf(value, deep + 1)}`)

  return `{ ${[...fields, ...(every.length > MOST_FIELDS ? ['…'] : [])].join(', ')} }`
}

const namesOf = (all: unknown): string[] =>
  Array.isArray(all) ? all.flatMap((one) => GoodSchema.safeParse(one).data?.name ?? []) : []

export const goodsAtIca = async (ask_ica: AskIca): Promise<string[]> => {
  const answer = read(
    'the goods',
    z.union([z.array(z.unknown()), z.looseObject({})]),
    await ask_ica(ICA_GOODS),
  )
  const lists = [namesOf(answer), ...Object.values(answer).map(namesOf)]
  const names = lists.reduce((most, some) => (some.length > most.length ? some : most))
  if (names.length < FEWEST_GOODS) {
    throw icaFailed(
      `the goods: ${String(names.length)} could be read in ${shapeOf(answer).slice(0, LONGEST_SHAPE)}`,
    )
  }

  return names
}

const canBeRead = (rows: readonly RawRow[]): boolean =>
  rows.length === 0 ||
  (rows.some(({ productName }) => (productName ?? '').trim() !== '') &&
    rows.some(({ isStrikedOver }) => typeof isStrikedOver === 'boolean'))

export const icaListWith = (deps: Asker, ask_ica: AskIca, ica_list_id: string): IcaList => {
  const kept = { rows: new Map<string, RawRow>() }

  const listNow = async (): Promise<RawList | undefined> =>
    listsIn(await ask_ica(ICA_LISTS)).find(({ offlineId }) => idOf(offlineId) === ica_list_id)

  return {
    read: async () => {
      const list = await listNow()
      if (list === undefined) return 'gone'
      const rows = list.rows ?? []
      if (!canBeRead(rows)) throw icaFailed('the lists: no row can be read')
      kept.rows = new Map(rows.map((row) => [idOf(row.offlineId), row]))

      return { name: titleOf(list), rows: list.rows?.map(asRow) }
    },
    send: async ({ created, changed, deleted }) => {
      const latestChange = stampOf(deps)
      const answer = await ask_ica(`${ICA_LISTS}/${ica_list_id}/sync`, {
        createdRows: created.map(({ id, name, quantity, is_ticked }) => ({
          offlineId: id,
          ...rawOf({ id, name, is_ticked, amount: quantity?.amount ?? null, unit: quantity?.unit ?? null }),
          sourceId: -1,
          recipes: [],
          latestChange,
        })),
        changedRows: changed.flatMap(({ id, to }) => {
          const row = kept.rows.get(id)

          return row === undefined ? [] : [{ ...row, ...rawOf(rowWith(asRow(row), to)), latestChange }]
        }),
        deletedRows: deleted.map((id) => kept.rows.get(id)?.offlineId ?? id),
      })
      if (!isWell(answer)) throw icaFailed(`sending: it answered ${String(answer.status)}`)
    },
  }
}
