import type { FastifyReply, FastifyRequest } from 'fastify'

import type { Deps } from '../deps.ts'

import { prolongSession, SESSION_SECONDS, startSession } from '../services/sessions.ts'
import { settingsOf } from '../services/settings.ts'
import { cookieOf, SESSION_COOKIE } from './request.ts'

interface Cookie {
  name: string
  value: string
  path: string
  seconds: number
}

const isSecure = ({ db }: Pick<Deps, 'db'>, { protocol, host }: FastifyRequest): boolean => {
  if (protocol === 'https') return true
  const { address } = settingsOf(db)

  return address !== null && address === `https://${host}`
}

export const giveCookie = (
  deps: Pick<Deps, 'db'>,
  request: FastifyRequest,
  reply: FastifyReply,
  { name, value, path, seconds }: Cookie,
): void => {
  void reply.header(
    'set-cookie',
    [
      `${name}=${value}`,
      `Path=${path}`,
      `Max-Age=${seconds}`,
      'HttpOnly',
      'SameSite=Lax',
      ...(isSecure(deps, request) ? ['Secure'] : []),
    ].join('; '),
  )
}

export const giveSession = (
  deps: Pick<Deps, 'db'>,
  request: FastifyRequest,
  reply: FastifyReply,
  account_id: string,
  now: Date,
): void =>
  giveCookie(deps, request, reply, {
    name: SESSION_COOKIE,
    value: startSession(deps.db, account_id, now),
    path: '/',
    seconds: SESSION_SECONDS,
  })

export const takeSession = (deps: Pick<Deps, 'db'>, request: FastifyRequest, reply: FastifyReply): void =>
  giveCookie(deps, request, reply, { name: SESSION_COOKIE, value: '', path: '/', seconds: 0 })

export const keepSession = (
  deps: Pick<Deps, 'db'>,
  request: FastifyRequest,
  reply: FastifyReply,
  now: Date,
): void => {
  const token = cookieOf(request, SESSION_COOKIE)
  if (token !== undefined && prolongSession(deps.db, token, now)) {
    giveCookie(deps, request, reply, {
      name: SESSION_COOKIE,
      value: token,
      path: '/',
      seconds: SESSION_SECONDS,
    })
  }
}
