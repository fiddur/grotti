import { asc, count, eq, inArray, notInArray } from 'drizzle-orm'
import { z } from 'zod'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'

import { connection, oauthClient } from '../db/schema.ts'
import { newId } from '../tokens.ts'

export interface Client {
  id: string
  name: string
  redirect_uris: string[]
  described_by: string | null
  is_phone: boolean
}

export const PHONE: Client = {
  id: 'grotti-android',
  name: 'Android',
  redirect_uris: ['io.github.fiddur.grotti:/signed-in', 'io.github.fiddur.grotti.develop:/signed-in'],
  described_by: null,
  is_phone: true,
}

const REGISTERED = 'app_'

const MOST_CLIENTS = 2000

const DOCUMENT_LASTS = 10 * 60 * 1000

const DOCUMENT_LIMITS = { limit: 20_000, patience: 5000 }

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']

const NOT_APPS = [
  'about:',
  'blob:',
  'content:',
  'data:',
  'file:',
  'filesystem:',
  'ftp:',
  'intent:',
  'javascript:',
  'jar:',
  'mailto:',
  'ldap:',
  'nfs:',
  'search-ms:',
  'smb:',
  'sms:',
  'ssh:',
  'tel:',
  'telnet:',
  'vbscript:',
  'view-source:',
  'ws:',
  'wss:',
]

const isNotAnApp = (protocol: string): boolean => NOT_APPS.includes(protocol) || protocol.startsWith('ms-')

const isLoopback = ({ protocol, hostname }: URL): boolean =>
  protocol === 'http:' && LOOPBACK.includes(hostname)

export const mayRedirectTo = (address: string): boolean => {
  if (!URL.canParse(address) || address.includes('#')) return false
  const url = new URL(address)
  if (url.username !== '' || url.password !== '') return false
  if (url.protocol === 'https:') return true

  if (url.protocol === 'http:') return isLoopback(url)

  return url.href.startsWith(`${url.protocol}/`) && !isNotAnApp(url.protocol)
}

export const isSameRedirect = (registered: string, asked: string): boolean => {
  if (registered === asked) return true
  if (!mayRedirectTo(registered) || !mayRedirectTo(asked)) return false
  const [one, other] = [new URL(registered), new URL(asked)]

  return (
    isLoopback(one) &&
    isLoopback(other) &&
    one.hostname === other.hostname &&
    one.pathname === other.pathname &&
    one.search === other.search
  )
}

export const siteOf = (address: string): string | null => {
  const url = new URL(address)

  return url.protocol === 'https:' ? url.host : null
}

const ClientNameSchema = z
  .string()
  .transform((name) => name.replaceAll(/\p{C}/gu, '').trim().slice(0, 100))
  .optional()

const DescriptionSchema = z.object({
  client_name: ClientNameSchema,
  redirect_uris: z.array(z.string().max(500).refine(mayRedirectTo)).min(1).max(10),
})

const DocumentSchema = DescriptionSchema.extend({ client_id: z.string() })

const nameOf = (given: string | undefined, address: string): string =>
  given === undefined || given === '' ? (siteOf(address) ?? new URL(address).protocol.slice(0, -1)) : given

const clientFrom = (
  { id, name, redirect_uris }: typeof oauthClient.$inferSelect,
  described_by: string | null,
): Client => ({ id, name, redirect_uris, described_by, is_phone: false })

const makeRoom = (db: Database): void => {
  const total = db.select({ total: count() }).from(oauthClient).get()?.total ?? 0
  if (total < MOST_CLIENTS) return

  const connected = db.select({ id: connection.client_id }).from(connection).all()
  const oldest = db
    .select({ id: oauthClient.id })
    .from(oauthClient)
    .where(
      notInArray(
        oauthClient.id,
        connected.flatMap(({ id }) => (id === null ? [] : [id])),
      ),
    )
    .orderBy(asc(oauthClient.created_at))
    .limit(100)
    .all()
  db.delete(oauthClient)
    .where(
      inArray(
        oauthClient.id,
        oldest.map(({ id }) => id),
      ),
    )
    .run()
}

type Registered = Client | { error: 'invalid_client_metadata' | 'invalid_redirect_uri' }

export const registerClient = ({ db, now }: Pick<Deps, 'db' | 'now'>, body: unknown): Registered => {
  const { data, error } = DescriptionSchema.safeParse(body)
  const [first] = data?.redirect_uris ?? []
  if (data === undefined || first === undefined) {
    const is_redirect = error?.issues.some(({ path }) => path[0] === 'redirect_uris') === true

    return { error: is_redirect ? 'invalid_redirect_uri' : 'invalid_client_metadata' }
  }

  makeRoom(db)
  const saved = db
    .insert(oauthClient)
    .values({
      id: `${REGISTERED}${newId()}`,
      name: nameOf(data.client_name, first),
      redirect_uris: data.redirect_uris,
      created_at: now().toISOString(),
    })
    .returning()
    .get()

  return clientFrom(saved, null)
}

export const isKnownClient = (db: Database, id: string): boolean =>
  id === PHONE.id || db.select().from(oauthClient).where(eq(oauthClient.id, id)).get() !== undefined

const isDocumentAddress = (id: string): boolean => {
  if (id.length > 500 || !URL.canParse(id)) return false
  const { protocol, pathname, username, password, href } = new URL(id)

  return (
    protocol === 'https:' &&
    pathname !== '/' &&
    username === '' &&
    password === '' &&
    href === id &&
    !id.includes('#')
  )
}

const readDocument = async ({ ask_outside }: Pick<Deps, 'ask_outside'>, id: string) => {
  try {
    const { status, body } = await ask_outside(new URL(id), DOCUMENT_LIMITS)
    const { data } = DocumentSchema.safeParse(status === 200 ? JSON.parse(body) : undefined)

    return data?.client_id === id ? data : undefined
  } catch {
    return undefined
  }
}

export const clientOf = async (
  deps: Pick<Deps, 'db' | 'now' | 'ask_outside'>,
  id: string,
): Promise<Client | undefined> => {
  if (id === PHONE.id) return PHONE

  const { db, now } = deps
  const known = db.select().from(oauthClient).where(eq(oauthClient.id, id)).get()
  const asked_at = now()
  if (id.startsWith(REGISTERED)) {
    return known === undefined ? undefined : clientFrom(known, null)
  }
  if (!isDocumentAddress(id)) return undefined

  const described_by = new URL(id).host
  if (known !== undefined && Date.parse(known.created_at) + DOCUMENT_LASTS > asked_at.getTime()) {
    return clientFrom(known, described_by)
  }

  const read = await readDocument(deps, id)
  const [first] = read?.redirect_uris ?? []
  if (read === undefined || first === undefined) return undefined

  makeRoom(db)
  const held = {
    name: nameOf(read.client_name, id),
    redirect_uris: read.redirect_uris,
    created_at: asked_at.toISOString(),
  }
  const saved = db
    .insert(oauthClient)
    .values({ id, ...held })
    .onConflictDoUpdate({ target: oauthClient.id, set: held })
    .returning()
    .get()

  return clientFrom(saved, described_by)
}
