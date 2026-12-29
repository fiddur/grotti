import type { PasskeyDoor, SignInState } from '@grotti/shared'
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

import { localPath, providerKeys } from '@grotti/shared'
import { operations } from '@grotti/shared/operations'
import { LangSchema, NameSchema } from '@grotti/shared/schemas'
import { z } from 'zod'

import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { Door } from '../services/doors.ts'

import { giveCookie, giveSession, takeSession } from '../gateway/cookies.ts'
import { limitCodes, limitSignIns } from '../gateway/limits.ts'
import { callOf, cookieOf, isFromElsewhere, SESSION_COOKIE } from '../gateway/request.ts'
import { refused } from '../refusal.ts'
import { hasAccounts } from '../services/accounts.ts'
import { CHALLENGE_SECONDS } from '../services/challenges.ts'
import { checkDoor, enterThrough } from '../services/doors.ts'
import { readLink, spendLink } from '../services/links.ts'
import {
  accountByPasskey,
  readRegistration,
  registrationOptions,
  savePasskey,
  signInOptions,
} from '../services/passkeys.ts'
import { finishAsking, startAsking } from '../services/provider-sign-in.ts'
import { providerOf } from '../services/providers.ts'
import { recover } from '../services/recovery.ts'
import { originIn, updateServerSettings } from '../services/server-settings.ts'
import { endSession } from '../services/sessions.ts'
import { mailServerOf, settingsOf } from '../services/settings.ts'
import { isSetupCode } from '../services/setup.ts'
import { digestOf, newId } from '../tokens.ts'

const TokenSchema = z.string().min(1).max(200)

const lang = { lang: LangSchema, own_lang: LangSchema.optional() }

const PasskeyDoorSchema = z.discriminatedUnion('for', [
  z.object({
    for: z.literal('setup'),
    code: TokenSchema,
    name: NameSchema,
    address: z.string().max(300),
    ...lang,
  }),
  z.object({ for: z.literal('join'), token: TokenSchema, name: NameSchema, ...lang }),
  z.object({ for: z.literal('sign_up'), name: NameSchema, ...lang }),
  z.object({ for: z.literal('add') }),
])

const RecoverSchema = z.object({ code: TokenSchema, address: z.string().max(300).optional() })

const NextSchema = z
  .string()
  .max(2500)
  .regex(/^[\x21-\x7E]*$/)
  .optional()
  .catch(undefined)

const ProviderDoorSchema = z.discriminatedUnion('for', [
  z.object({ for: z.literal('sign_in'), ...lang, next: NextSchema }),
  z.object({
    for: z.literal('join'),
    token: TokenSchema,
    name: NameSchema.optional(),
    ...lang,
    next: NextSchema,
  }),
  z.object({ for: z.literal('sign_up'), name: NameSchema.optional(), ...lang, next: NextSchema }),
  z.object({ for: z.literal('add'), ...lang }),
])

const holdsClientData = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'response' in value &&
  typeof value.response === 'object' &&
  value.response !== null &&
  'clientDataJSON' in value.response &&
  typeof value.response.clientDataJSON === 'string'

const RegistrationSchema = z.object({
  door: PasskeyDoorSchema,
  response: z.custom<RegistrationResponseJSON>(holdsClientData),
  passkey_name: NameSchema.optional(),
})

const AuthenticationSchema = z.object({ response: z.custom<AuthenticationResponseJSON>(holdsClientData) })

const SecretSchema = z.string().trim().min(1).max(1000).optional()

const SecretsSchema = z.object({
  settings: operations.update_server_settings.input,
  secrets: z.object({
    google_client_secret: SecretSchema,
    oidc_client_secret: SecretSchema,
    email_password: z.string().min(1).max(1000).optional(),
  }),
})

const ProviderKeySchema = z.enum(providerKeys)

const FLOW_COOKIE = 'grotti_flow'

const FLOW_PATH = '/api/auth'

const read = <Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> => {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw refused('bad_request', z.prettifyError(parsed.error))

  return parsed.data
}

const doorOf = (door: Exclude<PasskeyDoor, { for: 'add' }>): Door => {
  if (door.for === 'setup') return { for: 'setup', code: door.code, address: originIn(door.address) }
  if (door.for === 'join') return { for: 'join', token_hash: digestOf(door.token) }

  return { for: 'sign_up' }
}

const asked = ({ url }: FastifyRequest): URLSearchParams =>
  new URLSearchParams(url.includes('?') ? url.slice(url.indexOf('?') + 1) : '')

export const registerSignInRoutes = (app: FastifyInstance, deps: Deps): void => {
  const { db } = deps

  const inBrowser = (request: FastifyRequest): Viewer => {
    const { viewer } = callOf(deps, request)
    if (viewer === null || viewer.connection !== null) throw refused('not_signed_in')

    return viewer
  }

  const write = (
    url: string,
    answer: (request: FastifyRequest, reply: FastifyReply, now: Date) => unknown,
    method: 'POST' | 'PUT' = 'POST',
  ) => {
    app.route({
      method,
      url,
      handler: async (request, reply) => {
        void reply.header('cache-control', 'no-store')
        if (isFromElsewhere(request)) throw refused('not_allowed', 'Not from another site')
        limitSignIns(deps, request)

        return answer(request, reply, deps.now())
      },
    })
  }

  const setUp = (request: FastifyRequest, door: PasskeyDoor): void => {
    if (door.for !== 'setup' || hasAccounts(db)) return
    limitCodes(deps, request, () => (isSetupCode(db, door.code) ? true : undefined))
  }

  app.get('/api/auth/state', (request, reply): SignInState => {
    void reply.header('cache-control', 'no-store')
    const {
      name,
      address,
      run_by,
      contact_email,
      default_lang,
      who_can_join,
      oidc_name,
      ica_on,
      offers_android_app,
    } = settingsOf(db)

    return {
      needs_setup: !hasAccounts(db),
      signed_in: callOf(deps, request).viewer !== null,
      name,
      address,
      run_by,
      contact_email,
      default_lang,
      who_can_join,
      google: providerOf(deps, 'google') !== undefined,
      oidc: providerOf(deps, 'oidc') === undefined ? null : oidc_name,
      sends_email: mailServerOf(deps) !== undefined,
      offers_ica: ica_on,
      offers_android_app: offers_android_app && deps.android_app !== null,
      android_app_id: deps.config.apk_id,
    }
  })

  write('/api/auth/passkey/sign-in/options', (_request, _reply, now) => signInOptions(db, now))

  write('/api/auth/passkey/sign-in', async (request, reply, now) => {
    const { response } = read(AuthenticationSchema, request.body)
    giveSession(deps, request, reply, await accountByPasskey(db, response, now), now)

    return { done: true }
  })

  write('/api/auth/passkey/register/options', (request, _reply, now) => {
    const door = read(PasskeyDoorSchema, request.body)
    if (door.for === 'add') {
      return registrationOptions(db, { purpose: 'add', person: inBrowser(request).account }, now)
    }
    setUp(request, door)
    const entrance = doorOf(door)
    checkDoor(db, entrance, now)

    return registrationOptions(
      db,
      {
        purpose: door.for,
        person: { id: newId(), name: door.name },
        address: entrance.for === 'setup' ? entrance.address : undefined,
      },
      now,
    )
  })

  write('/api/auth/passkey/register', async (request, reply, now) => {
    const { door, response, passkey_name } = read(RegistrationSchema, request.body)
    const at = now.toISOString()
    const named = { name: passkey_name ?? at.slice(0, 10), at }

    if (door.for === 'add') {
      const { id } = inBrowser(request).account
      const made = await readRegistration(db, { purpose: 'add', response }, now)
      if (made.person_id !== id) throw refused('not_signed_in')
      savePasskey(db, made, named)

      return { household_id: null, list_id: null }
    }

    setUp(request, door)
    const entrance = doorOf(door)
    const address = entrance.for === 'setup' ? entrance.address : undefined
    const made = await readRegistration(db, { purpose: door.for, response, address }, now)
    const entered = db.transaction(
      () => {
        const person = { id: made.person_id, name: door.name, lang: door.lang, own_lang: door.own_lang }
        const into = enterThrough(db, entrance, person, now)
        savePasskey(db, made, named)

        return into
      },
      { behavior: 'immediate' },
    )
    giveSession(deps, request, reply, made.person_id, now)

    return entered
  })

  write('/api/auth/link/read', (request, _reply, now) => {
    const found = readLink(db, read(z.object({ token: TokenSchema }), request.body).token, now)
    if (found === undefined) throw refused('not_found', 'The link does not work any more')

    return { name: found.name }
  })

  write('/api/auth/link/use', (request, reply, now) => {
    const found = spendLink(db, read(z.object({ token: TokenSchema }), request.body).token, 'locked_out', now)
    if (found === undefined) throw refused('not_found', 'The link does not work any more')
    giveSession(deps, request, reply, found.id, now)

    return { done: true }
  })

  write('/api/auth/recover', (request, reply, now) => {
    const { code, address } = read(RecoverSchema, request.body)
    const moved_to = address === undefined ? undefined : originIn(address)
    const { id } = limitCodes(deps, request, () => recover(db, { code, moved_to }, now))
    giveSession(deps, request, reply, id, now)

    return { done: true }
  })

  write('/api/auth/sign-out', (request, reply) => {
    const token = cookieOf(request, SESSION_COOKIE)
    if (token !== undefined) endSession(db, token)
    takeSession(deps, request, reply)

    return { done: true }
  })

  write(
    '/api/server/settings-and-secrets',
    (request) => {
      const viewer = inBrowser(request)
      const { settings, secrets } = read(SecretsSchema, request.body)

      return db.transaction(() => updateServerSettings(deps, viewer, settings, secrets), {
        behavior: 'immediate',
      })
    },
    'PUT',
  )

  const flow = (request: FastifyRequest, reply: FastifyReply, value: string, seconds: number) =>
    giveCookie(deps, request, reply, { name: FLOW_COOKIE, value, path: FLOW_PATH, seconds })

  write('/api/auth/:provider/start', async (request, reply, now) => {
    const { provider: key } = read(z.object({ provider: ProviderKeySchema }), request.params)
    const door = read(ProviderDoorSchema, request.body)
    const account_id = door.for === 'add' ? inBrowser(request).account.id : null
    const { url, kept } = await startAsking(deps, key, door, account_id, now)
    flow(request, reply, kept, CHALLENGE_SECONDS)

    return { url }
  })

  app.get('/api/auth/:provider/callback', async (request, reply) => {
    void reply.header('cache-control', 'no-store')
    const now = deps.now()
    const { provider: key } = read(z.object({ provider: ProviderKeySchema }), request.params)
    const { viewer } = callOf(deps, request)
    const kept = cookieOf(request, FLOW_COOKIE)
    flow(request, reply, '', 0)

    const outcome = await finishAsking(
      deps,
      key,
      { answer: asked(request), kept, signed_in_id: viewer?.connection === null ? viewer.account.id : null },
      now,
    )
    if ('failure' in outcome) request.log.info({ err: outcome.failure }, 'sign-in service failed')
    if ('problem' in outcome) {
      const { page, problem, next } = outcome

      return reply.redirect(
        `${page}?${new URLSearchParams({ problem, ...(next === undefined ? {} : { next }) }).toString()}`,
      )
    }
    if (outcome.picture_failure !== undefined) {
      request.log.info({ err: outcome.picture_failure }, 'could not get the picture')
    }
    if (outcome.starts_session) giveSession(deps, request, reply, outcome.account_id, now)

    return reply.redirect(localPath(outcome.next))
  })
}
