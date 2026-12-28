import type { FastifyRequest } from 'fastify'

import type { Deps } from '../deps.ts'
import type { Caller } from './handler.ts'
import type { Viewer } from './viewer.ts'

import { refused } from '../refusal.ts'
import { oldestApp } from '../version.ts'
import { isOlder } from './versions.ts'
import { noteUse, viewerByAccessToken, viewerBySession } from './viewer.ts'

export const SESSION_COOKIE = 'grotti_session'

export const APP_VERSION_HEADER = 'grotti-app-version'

const FROM_ELSEWHERE = ['cross-site', 'same-site']

export const cookieOf = (request: FastifyRequest, name: string): string | undefined =>
  request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)

const bearerOf = (request: FastifyRequest): string | undefined =>
  /^Bearer +(\S+)$/i.exec(request.headers.authorization ?? '')?.[1]

export const isFromElsewhere = ({ headers, host }: FastifyRequest): boolean => {
  const site = headers['sec-fetch-site']
  if (site !== undefined) return FROM_ELSEWHERE.some((one) => one === site)
  if (headers.origin === undefined) return false

  return !URL.canParse(headers.origin) || new URL(headers.origin).host !== host
}

const isRead = ({ method }: FastifyRequest): boolean => method === 'GET' || method === 'HEAD'

const versionIn = ({ headers }: FastifyRequest): string | null => {
  const version = headers[APP_VERSION_HEADER]

  return typeof version === 'string' ? version.slice(0, 40) : null
}

export const appViewer = (deps: Deps, request: FastifyRequest, now: Date): Viewer | null => {
  const bearer = bearerOf(request)
  const viewer = bearer === undefined ? null : viewerByAccessToken(deps.db, bearer, now)
  if (viewer?.connection) noteUse(deps.db, viewer.connection.id, now, versionIn(request))

  return viewer
}

const viewerOf = (deps: Deps, request: FastifyRequest, now: Date): Viewer | null => {
  if (request.headers.authorization !== undefined) {
    const viewer = appViewer(deps, request, now)

    return viewer?.connection?.kind === 'assistant' ? null : viewer
  }

  const token = cookieOf(request, SESSION_COOKIE)
  if (token === undefined || (!isRead(request) && isFromElsewhere(request))) return null

  return viewerBySession(deps.db, token, now)
}

export const callOf = (deps: Deps, request: FastifyRequest): Caller => {
  const now = deps.now()

  return { deps, now, viewer: viewerOf(deps, request, now) }
}

export const refuseOldApp = (request: FastifyRequest): void => {
  const version = request.headers[APP_VERSION_HEADER]
  if (typeof version === 'string' && isOlder(version, oldestApp)) {
    throw refused('app_too_old', `This server needs version ${oldestApp} of the app or newer`)
  }
}
