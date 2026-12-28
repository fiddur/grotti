import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

const SIGN_IN = 'https://ims.icagruppen.se'

const SERVICES = ['https://apimgw-pub.ica.se', 'https://apim-pub.gw.ica.se']

const LISTS = '/sverige/digx/mobile/shoppinglistservice/v1/shoppinglists'

const AUTHORIZE = '/oauth/v2/authorize'

const TOKEN = '/oauth/v2/token'

const LOGIN = '/authn/authenticate/IcaCustomers'

const DISCOVERY = [
  '/oauth/v2/oauth-anonymous/.well-known/openid-configuration',
  '/.well-known/openid-configuration',
]

const APP_CLIENT = {
  client_id: 'ica-app-dcr-registration',
  client_secret: 'uxLHTBvZ-Z2fV-SbrHl1E-tz7vB3jQFrwAdSLlbVMMu1rxDdvJU0s8KGu9d1wLS4',
}

const APP_ADDRESS = 'icacurity://app'

const ACR = 'urn:se:curity:authentication:html-form:IcaCustomers'

const USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'

const PATIENCE = 30_000

const MOST_REDIRECTS = 6

export const TEST_TITLE = 'Grotti test (kan tas bort)'

export interface Terminal {
  say: (line: string) => void
  askHidden: (question: string) => Promise<string>
  askLine: (question: string) => Promise<string>
}

export interface CheckDeps extends Terminal {
  ask: (url: string, asked: RequestInit) => Promise<Response>
  now: () => Date
  stopped: AbortSignal
}

type Fields = Record<string, unknown>

interface Answer {
  status: number
  headers: Headers
  text: string
  json: unknown
  ms: number
}

const halt = (message: string) => Object.assign(new Error(message), { is_halt: true })

const isHalt = (failure: unknown): failure is Error =>
  failure instanceof Error && 'is_halt' in failure && failure.is_halt === true

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fieldsIn = (value: unknown): Fields => (isFields(value) ? value : {})

const listIn = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isFields) : [])

const textIn = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

const jsonIn = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const codeOf = (failure: unknown): string => {
  const cause = failure instanceof Error ? failure.cause : undefined
  const code = cause instanceof Error && 'code' in cause ? cause.code : undefined
  const name = failure instanceof Error ? failure.name : 'unknown failure'

  return typeof code === 'string' ? `${name}, ${code}` : name
}

export const withoutPrivate = (text: string, most = 300): string =>
  text
    .replaceAll(/[^\s"'<>@]+@[^\s"'<>@]+/g, '[address]')
    .replaceAll(/[\w\-+=]{32,}/g, '[key]')
    .replaceAll(/(?!\d{4}-\d{2}-\d{2}T)\b\d[\d-]{5,}\d/g, '[number]')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, most)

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

  return `${century}${short}`
}

const kindOf = (value: unknown): string => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return value.length === 0 ? 'empty list' : 'list'
  if (typeof value === 'number') return Number.isInteger(value) ? 'whole number' : 'decimal number'
  if (typeof value === 'boolean') return 'true or false'
  if (typeof value === 'string') return value === '' ? 'empty text' : 'text'

  return 'object'
}

export const fieldsOf = (things: readonly Fields[]): string => {
  const names = [...new Set(things.flatMap((thing) => Object.keys(thing)))].toSorted()

  return names
    .map((name) => {
      const kinds = things.map((thing) => (name in thing ? kindOf(thing[name]) : 'left out'))

      return `${withoutPrivate(name)}: ${[...new Set(kinds)].toSorted().join(' / ')}`
    })
    .join('; ')
}

const unescaped = (text: string): string =>
  text
    .replaceAll(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replaceAll(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

const attributesIn = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name = '', double, single]) => [
      name.toLowerCase(),
      unescaped(double ?? single ?? ''),
    ]),
  )

interface Form {
  action: string
  inputs: { name: string; type: string; value: string }[]
}

const formsIn = (html: string): Form[] =>
  [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].map(([, tag = '', inside = '']) => ({
    action: attributesIn(tag)['action'] ?? '',
    inputs: [...inside.matchAll(/<input\b([^>]*)>/gi)].flatMap(([, input = '']) => {
      const { name, type = 'text', value = '' } = attributesIn(input)

      return name === undefined ? [] : [{ name, type: type.toLowerCase(), value }]
    }),
  }))

const namesIn = (forms: readonly Form[]): string => {
  const names = forms.map(({ inputs }) => inputs.map(({ name, type }) => `${name} (${type})`).join(', '))

  return names.length === 0 ? 'no form' : withoutPrivate(names.join(' | '))
}

const hintsIn = (html: string): string => {
  const hints = {
    'a word for wrong': /felaktig|fel lösenord|stämmer inte|incorrect|invalid|wrong/i,
    'a word for locked': /låst|spärra|locked|blocked/i,
    'too many attempts': /för många|too many/i,
    BankID: /bankid/i,
    captcha: /captcha/i,
  }
  const words = unescaped(
    html.replaceAll(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replaceAll(/<[^>]*>/g, ' '),
  )
  const found = Object.entries(hints).flatMap(([name, hint]) => (hint.test(words) ? [name] : []))

  return found.length === 0 ? 'none of the words looked for' : found.join(', ')
}

const parameterIn = (address: string, name: string): string | undefined =>
  URL.canParse(address) ? textIn(new URL(address).searchParams.get(name)) : undefined

const cookieJar = () => {
  const cookies = new Map<string, string>()

  return {
    keep: (headers: Headers) => {
      for (const line of headers.getSetCookie()) {
        const [pair = '', ...rules] = line.split(';')
        const at = pair.indexOf('=')
        const [name, value] = [pair.slice(0, at).trim(), pair.slice(at + 1).trim()]
        if (value === '' || rules.some((rule) => /^\s*max-age\s*=\s*0\s*$/i.test(rule))) cookies.delete(name)
        else cookies.set(name, value)
      }
    },
    header: () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
  }
}

const request = async (
  { ask, stopped }: Pick<CheckDeps, 'ask' | 'stopped'>,
  url: string,
  { headers, ...asked }: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Answer> => {
  if (![SIGN_IN, ...SERVICES].includes(new URL(url).origin)) {
    throw halt(`ICA pointed to another server, ${withoutPrivate(new URL(url).host)}. Nothing was sent to it.`)
  }
  const started = performance.now()
  const answer = await ask(url, {
    ...asked,
    redirect: 'manual',
    signal: AbortSignal.any([stopped, AbortSignal.timeout(PATIENCE)]),
    headers: { 'user-agent': USER_AGENT, ...headers },
  })
  const text = await answer.text()

  return {
    status: answer.status,
    headers: answer.headers,
    text,
    json: jsonIn(text),
    ms: Math.round(performance.now() - started),
  }
}

const formHeaders = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }

const formBody = (fields: Record<string, string>): string => new URLSearchParams(fields).toString()

const isWell = ({ status }: Answer): boolean => status >= 200 && status < 300

const failed = (step: string, { status }: Answer): Error =>
  halt(`Sign-in stopped at “${step}”: ICA answered HTTP ${status}, which was not expected.`)

interface Client {
  client_id: string
  client_secret: string
  scope: string
}

interface Tokens {
  access: string
  refresh: string
  ends_at: number
}

const tokensIn = (step: string, answer: Answer, now: Date, before?: Tokens): Tokens => {
  const given = fieldsIn(answer.json)
  const [access, refresh] = [textIn(given['access_token']), textIn(given['refresh_token']) ?? before?.refresh]
  if (!isWell(answer) || access === undefined || refresh === undefined) throw failed(step, answer)
  const seconds = Number(given['expires_in'])

  return { access, refresh, ends_at: now.getTime() + (Number.isFinite(seconds) ? seconds : 300) * 1000 }
}

const lifetimeIn = (token: unknown): string => {
  const [, middle = ''] = typeof token === 'string' ? token.split('.') : []
  const claims = fieldsIn(jsonIn(Buffer.from(middle, 'base64url').toString('utf8')))
  const [from, until] = [Number(claims['iat']), Number(claims['exp'])]

  return Number.isFinite(from) && Number.isFinite(until)
    ? `it says itself that it lasts ${((until - from) / 86_400).toFixed(1)} days`
    : 'it does not say how long it lasts'
}

const tellTokens = ({ say }: CheckDeps, { json }: Answer) => {
  const given = fieldsIn(json)
  const numbers = Object.entries(given).flatMap(([name, value]) =>
    typeof value === 'number' ? [`${withoutPrivate(name)} ${value}`] : [],
  )
  say(
    `  Fields: ${Object.keys(given)
      .map((name) => withoutPrivate(name))
      .join(', ')}`,
  )
  say(`  Numbers: ${numbers.join(', ') || 'none'}`)
  say(`  Refresh token: ${lifetimeIn(given['refresh_token'])}`)
}

interface Page extends Answer {
  went_to: string[]
}

const walk = async (
  deps: CheckDeps,
  jar: ReturnType<typeof cookieJar>,
  url: string,
  form?: Record<string, string>,
): Promise<Page> => {
  const went_to: string[] = []
  let [here, sent] = [url, form]
  for (let turn = 0; turn <= MOST_REDIRECTS; turn += 1) {
    const cookie = jar.header()
    const answer = await request(deps, here, {
      method: sent === undefined ? 'GET' : 'POST',
      headers: {
        ...(cookie === '' ? {} : { cookie }),
        ...(sent === undefined ? {} : { 'content-type': formHeaders['content-type'] }),
      },
      ...(sent === undefined ? {} : { body: formBody(sent) }),
    })
    jar.keep(answer.headers)
    const location = answer.headers.get('location')
    if (answer.status < 300 || answer.status > 399 || location === null) return { ...answer, went_to }
    if (sent !== undefined && answer.status > 303) throw failed('sending a form on', answer)
    here = new URL(location, here).toString()
    went_to.push(here)
    if (here.startsWith(APP_ADDRESS)) return { ...answer, went_to }
    sent = undefined
  }
  throw halt('Sign-in stopped: ICA kept sending the script on to new pages.')
}

const registerClient = async (deps: CheckDeps): Promise<Client> => {
  const { say } = deps
  const boot = await request(deps, `${SIGN_IN}${TOKEN}`, {
    method: 'POST',
    headers: formHeaders,
    body: formBody({
      ...APP_CLIENT,
      grant_type: 'client_credentials',
      scope: 'dcr',
      response_type: 'token',
    }),
  })
  say(`  1. A key to register with: HTTP ${boot.status}`)
  const key = textIn(fieldsIn(boot.json)['access_token'])
  if (!isWell(boot) || key === undefined) throw failed('a key to register with', boot)

  const made = await request(deps, `${SIGN_IN}/register`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({ software_id: 'dcr-ica-app-template' }),
  })
  say(`  2. Registering this connection: HTTP ${made.status}`)
  const given = fieldsIn(made.json)
  const [client_id, client_secret] = [textIn(given['client_id']), textIn(given['client_secret'])]
  if (!isWell(made) || client_id === undefined || client_secret === undefined) {
    throw failed('registering this connection', made)
  }
  const scope = textIn(given['scope']) ?? ''
  say(`     Rights: ${withoutPrivate(scope) || 'none named'}`)

  return { client_id, client_secret, scope }
}

const codeFor = async (
  deps: CheckDeps,
  { client_id, scope }: Client,
  challenge: string,
  person: { number: string; password: string },
): Promise<string> => {
  const { say } = deps
  const jar = cookieJar()
  const query = new URLSearchParams({
    client_id,
    scope,
    redirect_uri: APP_ADDRESS,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'login',
    acr: ACR,
  })
  const page = await walk(deps, jar, `${SIGN_IN}${AUTHORIZE}?${query.toString()}`)
  const forms = formsIn(page.text)
  say(`  3. The sign-in page: HTTP ${page.status}, ${page.went_to.length} redirects, ${namesIn(forms)}`)
  const state = page.went_to.map((address) => parameterIn(address, 'state')).find((one) => one !== undefined)
  if (!isWell(page)) throw failed('the sign-in page', page)

  const inputs = forms.find((form) => form.inputs.some(({ type }) => type === 'password'))?.inputs ?? []
  const hidden = inputs.filter(({ type }) => type === 'hidden').map(({ name, value }) => [name, value])
  const signed = await walk(deps, jar, `${SIGN_IN}${LOGIN}`, {
    ...Object.fromEntries(hidden),
    [inputs.find(({ name }) => /user/i.test(name))?.name ?? 'userName']: person.number,
    [inputs.find(({ type }) => type === 'password')?.name ?? 'password']: person.password,
  })
  const answered = formsIn(signed.text)
  say(
    `  4. Personnummer and password: HTTP ${signed.status}, ${signed.went_to.length} redirects, ${namesIn(answered)}`,
  )
  const early = signed.went_to.map((address) => parameterIn(address, 'code')).find((one) => one !== undefined)
  if (early !== undefined) return early

  const pass = answered.find((form) =>
    form.inputs.some(({ name, value }) => name === 'token' && value !== ''),
  )
  if (pass === undefined) {
    if (signed.status >= 500) throw failed('personnummer and password', signed)
    say(`     On the page: ${hintsIn(signed.text)}`)
    throw halt(
      'ICA did not let you in. The password was tried once and not again, since several failed attempts may lock the account. Check it at ica.se before you run this again.',
    )
  }
  const given = Object.fromEntries(pass.inputs.map(({ name, value }) => [name, value]))
  const back = new URLSearchParams({ client_id, forceAuthN: 'true', acr: ACR })
  const done = await walk(deps, jar, `${SIGN_IN}${AUTHORIZE}?${back.toString()}`, {
    ...(state === undefined ? {} : { state }),
    ...given,
  })
  say(`  5. Back to the app: HTTP ${done.status}, ${done.went_to.length} redirects`)
  const code = done.went_to.map((address) => parameterIn(address, 'code')).find((one) => one !== undefined)
  if (code === undefined) throw failed('back to the app', done)

  return code
}

const signIn = async (deps: CheckDeps, person: { number: string; password: string }) => {
  const { say, now } = deps
  say('Signing in')
  const client = await registerClient(deps)
  const verifier = randomBytes(48).toString('hex')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const code = await codeFor(deps, client, challenge, person)
  const answer = await request(deps, `${SIGN_IN}${TOKEN}`, {
    method: 'POST',
    headers: formHeaders,
    body: formBody({
      ...client,
      code,
      grant_type: 'authorization_code',
      response_type: 'token',
      code_verifier: verifier,
      redirect_uri: APP_ADDRESS,
    }),
  })
  say(`  6. The keys: HTTP ${answer.status}`)
  const tokens = tokensIn('the keys', answer, now())
  tellTokens(deps, answer)

  return { client, tokens }
}

const basicOf = ({ client_id, client_secret }: Client): string =>
  `Basic ${Buffer.from(`${client_id}:${client_secret}`).toString('base64')}`

const askToRenew = (deps: CheckDeps, client: Client, refresh_token: string): Promise<Answer> =>
  request(deps, `${SIGN_IN}${TOKEN}`, {
    method: 'POST',
    headers: { ...formHeaders, authorization: basicOf(client) },
    body: formBody({ grant_type: 'refresh_token', refresh_token }),
  })

interface Session {
  client: Client
  tokens: Tokens
}

const askIca = async (
  deps: CheckDeps,
  session: Session,
  url: string,
  {
    method = 'GET',
    body,
    headers,
  }: { method?: string; body?: Fields; headers?: Record<string, string> } = {},
): Promise<Answer> => {
  if (session.tokens.ends_at - deps.now().getTime() < 60_000) {
    const renewed = await askToRenew(deps, session.client, session.tokens.refresh)
    session.tokens = tokensIn('renewing the key', renewed, deps.now(), session.tokens)
  }

  return request(deps, url, {
    method,
    headers: {
      authorization: `Bearer ${session.tokens.access}`,
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

const findServices = async (deps: CheckDeps): Promise<{ open: string[]; revoke: string | undefined }> => {
  const { say } = deps
  say('Can this machine reach ICA?')
  const open: string[] = []
  let is_abroad = false
  for (const service of SERVICES) {
    const status = await request(deps, `${service}${LISTS}`).then(
      (answer) => answer.status,
      (failure: unknown) => codeOf(failure),
    )
    say(`  ${new URL(service).host}: ${typeof status === 'number' ? `HTTP ${status}` : status}`)
    if (typeof status === 'number' && status !== 451 && status < 500) open.push(service)
    if (status === 451) {
      is_abroad = true
      say('    451 means that ICA only answers from Sweden.')
    }
  }
  let revoke: string | undefined
  let is_sign_in_there = false
  for (const path of DISCOVERY) {
    const answer = await request(deps, `${SIGN_IN}${path}`).catch((failure: unknown) => codeOf(failure))
    const told = typeof answer === 'string' ? answer : `HTTP ${answer.status}`
    say(`  ${new URL(SIGN_IN).host}, its description of itself: ${told}`)
    if (typeof answer === 'string') continue
    is_sign_in_there = true
    revoke ??= textIn(fieldsIn(answer.json)['revocation_endpoint'])
    if (isWell(answer)) break
  }
  if (is_abroad || open.length === 0 || !is_sign_in_there) {
    throw halt('ICA cannot be reached from here, so nothing was asked for and nothing was sent.')
  }

  return { open, revoke }
}

const interestingHeaders = ({ headers }: Answer): string => {
  const found = [...headers.keys()].filter((name) =>
    /^etag$|^last-modified$|^retry-after$|limit|^cache-control$/i.test(name),
  )

  return found.length === 0
    ? 'none about caching or limits'
    : found.map((name) => withoutPrivate(name)).join(', ')
}

const readLists = async (deps: CheckDeps, session: Session, open: readonly string[]) => {
  const { say } = deps
  say('Reading your lists')
  let first: { service: string; lists: Fields[] } | undefined
  for (const service of open) {
    const answer = await askIca(deps, session, `${service}${LISTS}`).catch((failure: unknown) =>
      codeOf(failure),
    )
    const host = new URL(service).host
    if (typeof answer === 'string') {
      say(`  ${host}: ${answer}`)
      continue
    }
    const given = fieldsIn(answer.json)
    const is_as_expected = isWell(answer) && Array.isArray(given['shoppingLists'])
    say(`  ${host}: HTTP ${answer.status}, ${answer.ms} ms, ${is_as_expected ? 'lists' : 'not lists'}`)
    if (!is_as_expected) continue
    const lists = listIn(given['shoppingLists'])
    say(`    Headers: ${interestingHeaders(answer)}`)
    const tag = answer.headers.get('etag')
    if (tag !== null) {
      const again = await askIca(deps, session, `${service}${LISTS}`, { headers: { 'if-none-match': tag } })
      say(`    Asked again with its tag: HTTP ${again.status}`)
    }
    first ??= { service, lists }
  }
  if (first === undefined) throw halt('Signed in, but no server of ICA’s gave the lists.')
  const rows = first.lists.flatMap((list) => listIn(list['rows']))
  say(
    `  You have ${first.lists.length} lists with ${rows.length} things. Only the names of ICA’s fields follow:`,
  )
  say(`  A list has: ${fieldsOf(first.lists)}`)
  say(`  A thing has: ${fieldsOf(rows)}`)

  return first
}

const stampOf = (now: Date): string => `${now.toISOString().slice(0, 19)}Z`

const nameOf = (row: Fields): string => String(row['productName'])

const isSameId = (one: unknown, other: unknown): boolean =>
  typeof one === 'string' && typeof other === 'string' && one.toUpperCase() === other.toUpperCase()

const rowIn = (rows: readonly Fields[], id: unknown): Fields | undefined =>
  rows.find((row) => isSameId(row['offlineId'], id))

const shown = (row: Fields): string => {
  const left_out = new Set(['id', 'offlineId', 'latestChange', 'recipes'])
  const kept = Object.entries(row).filter(([name]) => !left_out.has(name))

  return withoutPrivate(JSON.stringify(Object.fromEntries(kept)), 400)
}

export const differences = (sent: Fields, kept: Fields): string => {
  const names = [...new Set([...Object.keys(sent), ...Object.keys(kept)])].filter((name) => name !== 'id')
  const changed = names.filter((name) => JSON.stringify(sent[name]) !== JSON.stringify(kept[name]))
  const valueOf = (value: unknown) => (value === undefined ? 'nothing' : JSON.stringify(value))

  return changed.length === 0
    ? 'kept just as it was sent'
    : withoutPrivate(
        changed.map((name) => `${name} ${valueOf(sent[name])} became ${valueOf(kept[name])}`).join('; '),
        500,
      )
}

const newRow = (now: Date, productName: string, more: Fields = {}): Fields => ({
  offlineId: randomUUID().toUpperCase(),
  productName,
  isStrikedOver: false,
  sourceId: -1,
  recipes: [],
  latestChange: stampOf(now),
  ...more,
})

const listTests = (deps: CheckDeps, session: Session, service: string, list_id: string) => {
  const { say, now } = deps
  const address = `${service}${LISTS}/${list_id}`

  const sync = async (what: string, body: Fields): Promise<Answer> => {
    const answer = await askIca(deps, session, `${address}/sync`, { method: 'POST', body })
    const why = isWell(answer) ? '' : `: ${withoutPrivate(answer.text) || 'empty answer'}`
    say(`  ${what}: HTTP ${answer.status}, ${answer.ms} ms${why}`)

    return answer
  }

  const read = async (): Promise<{ list: Fields; rows: Fields[] }> => {
    const answer = await askIca(deps, session, address)
    if (!isWell(answer)) say(`  Reading the test list: HTTP ${answer.status}`)
    const list = fieldsIn(answer.json)

    return { list, rows: listIn(list['rows']) }
  }

  const change = async (what: string, id: unknown, to: Fields): Promise<Fields | undefined> => {
    const before = rowIn((await read()).rows, id)
    if (before === undefined) {
      say(`  ${what}: left out, since the thing is not on the test list`)

      return undefined
    }
    const sent = { ...before, latestChange: stampOf(now()), ...to }
    await sync(what, { changedRows: [sent] })
    const after = rowIn((await read()).rows, id)
    say(`    ${after === undefined ? 'It is gone afterwards' : differences(sent, after)}`)

    return after
  }

  return { sync, read, change }
}

type ListTests = ReturnType<typeof listTests>

const addThings = async ({ say, now }: CheckDeps, { sync, read }: ListTests) => {
  const before = await read()
  const things = {
    milk: newRow(now(), 'Mjölk', { quantity: 1.5, unit: 'l' }),
    eggs: newRow(now(), 'Ägg', { quantity: 12, unit: 'st' }),
    cardamom: newRow(now(), 'kardemumma'),
    bags: newRow(now(), 'Grottipåse', { quantity: 2, unit: 'påsar' }),
  }
  const sent = Object.values(things)
  const answer = await sync('Adding four things in one call', { createdRows: sent })
  const given = fieldsIn(answer.json)
  say(`    The answer has: ${isFields(answer.json) ? fieldsOf([given]) : kindOf(answer.json)}`)
  say(`    Things in the answer: ${listIn(given['rows']).length}`)
  const after = await read()
  say(`    Things on the list afterwards: ${after.rows.length}`)
  for (const thing of sent) {
    const kept = rowIn(after.rows, thing['offlineId'])
    say(`    ${nameOf(thing)}: ${kept === undefined ? 'not there' : differences(thing, kept)}`)
  }
  say(
    `    The list’s own latestChange ${before.list['latestChange'] === after.list['latestChange'] ? 'stayed the same' : 'moved'}`,
  )

  const again = await sync('Sending the same milk again, with the same id', { createdRows: [things.milk] })
  const milks = (await read()).rows.filter((row) => nameOf(row) === 'Mjölk').length
  say(`    Milk is on the list ${milks} time(s)${isWell(again) ? '' : ', and ICA said no'}`)

  return things
}

const changeThings = async (
  { say, now }: CheckDeps,
  { sync, read, change }: ListTests,
  { milk, eggs, cardamom, bags }: Awaited<ReturnType<typeof addThings>>,
) => {
  await change('Changing name and amount of the eggs', eggs['offlineId'], {
    productName: 'Ägg ekologiska',
    quantity: 6,
  })
  await change('Taking the amount off the milk', milk['offlineId'], { quantity: null, unit: null })
  await change('Ticking the cardamom', cardamom['offlineId'], { isStrikedOver: true })
  await change('Unticking the cardamom', cardamom['offlineId'], { isStrikedOver: false })
  const hour_ago = stampOf(new Date(now().getTime() - 3_600_000))
  await change('A change that says it is an hour old', bags['offlineId'], {
    quantity: 5,
    latestChange: hour_ago,
  })

  const bag = rowIn((await read()).rows, bags['offlineId']) ?? bags
  const bread = newRow(now(), 'Bröd')
  await sync('Adding, changing and removing in one call', {
    createdRows: [bread],
    changedRows: [{ ...bag, isStrikedOver: true, latestChange: stampOf(now()) }],
    deletedRows: [cardamom['offlineId']],
  })
  const { rows } = await read()
  const outcome = [
    rowIn(rows, bread['offlineId']) === undefined ? 'bread missing' : 'bread there',
    rowIn(rows, bags['offlineId'])?.['isStrikedOver'] === true ? 'bag ticked' : 'bag not ticked',
    rowIn(rows, cardamom['offlineId']) === undefined ? 'cardamom gone' : 'cardamom still there',
  ]
  say(`    ${outcome.join(', ')}`)

  await sync('Removing the cardamom once more', { deletedRows: [cardamom['offlineId']] })
  await sync('Changing the cardamom that is gone', {
    changedRows: [{ ...cardamom, productName: 'Kardemumma', latestChange: stampOf(now()) }],
  })
  const is_back = rowIn((await read()).rows, cardamom['offlineId']) !== undefined
  say(`    ${is_back ? 'It came back' : 'It stayed away'}`)
}

const tryInTheApp = async ({ say, askLine }: CheckDeps, { read }: ListTests) => {
  say('In ICA’s app, if you have it at hand')
  say(`  Open the list “${TEST_TITLE}”. Tick one thing, and add “2 dl grädde” and “bananer”.`)
  say('  What is on that list is shown here afterwards.')
  const answer = await askLine('  Press Enter when it is done, or write no and Enter to skip: ')
  if (answer.trim() !== '') {
    say('  Skipped')

    return
  }
  const { rows } = await read()
  for (const row of rows) say(`    ${shown(row)}`)
}

const isGone = ({ status, text }: Answer): boolean => status === 404 || (status < 300 && text.trim() === '')

const removeTestList = async (
  deps: CheckDeps,
  session: Session,
  service: string,
  id: string,
): Promise<boolean> => {
  const { say } = deps
  const address = `${service}${LISTS}/${id}`
  const removed = await askIca(deps, session, address, { method: 'DELETE' })
  say(`  Removing the test list: HTTP ${removed.status}`)
  const after = await askIca(deps, session, address)
  say(`    Asking for it afterwards: HTTP ${after.status}`)
  const all = await askIca(deps, session, `${service}${LISTS}`)
  if (!isWell(all)) return isGone(after)

  return !listIn(fieldsIn(all.json)['shoppingLists']).some((list) => isSameId(list['offlineId'], id))
}

const printOf = (list: Fields): string => createHash('sha256').update(JSON.stringify(list)).digest('hex')

const compareOthers = async (
  deps: CheckDeps,
  session: Session,
  service: string,
  before: readonly Fields[],
) => {
  const answer = await askIca(deps, session, `${service}${LISTS}`)
  if (!isWell(answer)) return
  const after = listIn(fieldsIn(answer.json)['shoppingLists'])
  const same = before.filter((list) =>
    after.some(
      (other) => isSameId(other['offlineId'], list['offlineId']) && printOf(other) === printOf(list),
    ),
  )
  deps.say(`  Your own lists: ${same.length} of ${before.length} are exactly as before`)
}

const tryRenewing = async (
  deps: CheckDeps,
  session: Session,
  service: string,
): Promise<string | undefined> => {
  const { say, now } = deps
  say('Renewing the key')
  const old = session.tokens.refresh
  const answer = await askToRenew(deps, session.client, old)
  say(`  HTTP ${answer.status}`)
  if (!isWell(answer)) return undefined
  session.tokens = tokensIn('renewing the key', answer, now(), session.tokens)
  tellTokens(deps, answer)
  const is_new = session.tokens.refresh !== old
  say(`  The refresh token is ${is_new ? 'a new one each time' : 'the same as before'}`)
  const read = await askIca(deps, session, `${service}${LISTS}`)
  say(`  Reading the lists with the new key: HTTP ${read.status}`)

  return is_new ? old : undefined
}

const signOut = async (
  deps: CheckDeps,
  session: Session,
  { old, revoke }: { old: string | undefined; revoke: string | undefined },
) => {
  const { say } = deps
  say('Signing out')
  if (old !== undefined) {
    const answer = await askToRenew(deps, session.client, old)
    say(`  Renewing with the refresh token that was already used: HTTP ${answer.status}`)
    if (isWell(answer)) session.tokens = tokensIn('renewing the key', answer, deps.now(), session.tokens)
    const next = await askToRenew(deps, session.client, session.tokens.refresh)
    say(`  Renewing with the latest one after that: HTTP ${next.status}`)
    if (isWell(next)) session.tokens = tokensIn('renewing the key', next, deps.now(), session.tokens)
  }
  if (revoke === undefined) {
    say('  ICA names no way to take a key back. The keys were never saved, and are gone when this ends.')

    return
  }
  const answer = await request(deps, revoke, {
    method: 'POST',
    headers: { ...formHeaders, authorization: basicOf(session.client) },
    body: formBody({ token: session.tokens.refresh, token_type_hint: 'refresh_token' }),
  })
  say(`  Taking the key back: HTTP ${answer.status}`)
  const after = await askToRenew(deps, session.client, session.tokens.refresh)
  say(`  Renewing after that: HTTP ${after.status}`)
}

const tellFailure = ({ say, stopped }: CheckDeps, failure: unknown) => {
  if (stopped.aborted) say('Stopped, as you asked.')
  else say(isHalt(failure) ? failure.message : `Something went wrong: ${codeOf(failure)}`)
}

const tryTheList = async (deps: CheckDeps, session: Session, service: string, id: string) => {
  const { say, now } = deps
  say(`Making the test list “${TEST_TITLE}”`)
  const made = await askIca(deps, session, `${service}${LISTS}`, {
    method: 'POST',
    body: {
      offlineId: id,
      title: TEST_TITLE,
      commentText: '',
      sortingStore: 0,
      rows: [],
      latestChange: stampOf(now()),
    },
  })
  const why = isWell(made) ? '' : `: ${withoutPrivate(made.text) || 'empty answer'}`
  say(`  HTTP ${made.status}, ${made.ms} ms${why}`)
  if (!isWell(made)) throw halt('ICA did not make the test list, so the rest was left out.')

  const tests = listTests(deps, session, service, id)
  say('Things on the test list')
  const things = await addThings(deps, tests)
  await changeThings(deps, tests, things)
  await tryInTheApp(deps, tests)
}

const askWho = async ({ say, askHidden, now }: CheckDeps) => {
  say('What you write next is not shown, and goes to ICA only.')
  let number: string | undefined
  while (number === undefined) {
    number = personalNumberIn(await askHidden('Personnummer (10 or 12 digits): '), now())
    if (number === undefined) say('  That is not a personnummer. Nothing was sent. Try again.')
  }
  let password = ''
  while (password === '') password = await askHidden('Password at ICA: ')

  return { number, password }
}

export const checkIca = async (deps: CheckDeps): Promise<boolean> => {
  const { say } = deps
  const cleaning = { ...deps, stopped: new AbortController().signal }
  let is_well = false
  let is_clean = true
  say('Grotti’s check of ICA')
  say(`It signs in once, makes a list called “${TEST_TITLE}”, changes things on it and removes it.`)
  say('It reads your other lists but never changes them, and shows no names or things from them.')
  say('Ctrl-C stops it and still removes the test list.')
  try {
    const { open, revoke } = await findServices(deps)
    const session: Session = await signIn(deps, await askWho(deps))
    const { service, lists } = await readLists(deps, session, open)
    const id = randomUUID().toUpperCase()
    let old: string | undefined
    try {
      await tryTheList(deps, session, service, id)
      old = await tryRenewing(deps, session, service)
      is_well = true
    } catch (failure) {
      tellFailure(deps, failure)
    }
    say('Cleaning up')
    is_clean = false
    is_clean = await removeTestList(cleaning, session, service, id)
    await compareOthers(cleaning, session, service, lists)
    await signOut(cleaning, session, { old, revoke })
  } catch (failure) {
    is_well = false
    tellFailure(deps, failure)
  }
  if (!is_clean) say(`The list “${TEST_TITLE}” may still be there. Remove it in ICA’s app.`)
  say(is_well && is_clean ? 'Done. All steps were tried.' : 'Done, but not all steps were tried.')
  say('Everything above can be copied and sent to Claude.')

  return is_well && is_clean
}

const ask = (question: string, is_hidden: boolean, stop: () => void): Promise<string> =>
  new Promise((resolve, reject) => {
    const nowhere = new Writable({ write: (_part, _encoding, done) => done() })
    const lines = createInterface({
      input: process.stdin,
      output: is_hidden ? nowhere : process.stdout,
      terminal: true,
      historySize: 0,
    })
    if (is_hidden) process.stdout.write(question)
    lines.on('SIGINT', () => {
      lines.close()
      process.stdout.write('\n')
      stop()
      reject(halt('Stopped, as you asked.'))
    })
    lines.question(is_hidden ? '' : question, (answer) => {
      lines.close()
      if (is_hidden) process.stdout.write('\n')
      resolve(answer)
    })
  })

const main = async () => {
  if (!process.stdin.isTTY) {
    console.error(
      'This asks for a password, so it has to run in a terminal. With Docker, use docker run -it.',
    )
    process.exitCode = 1

    return
  }
  const stopping = new AbortController()
  const stop = () => stopping.abort()
  process.on('SIGINT', stop)
  const is_well = await checkIca({
    ask: fetch,
    now: () => new Date(),
    stopped: stopping.signal,
    say: (line) => console.info(line),
    askHidden: (question) => ask(question, true, stop),
    askLine: (question) => ask(question, false, stop),
  })
  process.exitCode = is_well ? 0 : 1
}

if (import.meta.main !== false) await main()
