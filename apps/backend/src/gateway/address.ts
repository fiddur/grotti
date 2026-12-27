import type { FastifyRequest } from 'fastify'

import type { Deps } from '../deps.ts'

import { settingsOf } from '../services/settings.ts'

export const originOf = (address: string): string =>
  URL.canParse(address) ? new URL(address).origin : address

export const addressOf = ({ db }: Pick<Deps, 'db'>, request: FastifyRequest): string =>
  originOf(settingsOf(db).address ?? `${request.protocol}://${request.host}`)

const isMcp = ({ url }: FastifyRequest): boolean => /^\/mcp(?:$|[?/])/.test(url)

export const challengeFor = (deps: Pick<Deps, 'db'>, request: FastifyRequest): string => {
  const metadata = `${addressOf(deps, request)}/.well-known/oauth-protected-resource${isMcp(request) ? '/mcp' : ''}`
  const problem = request.headers.authorization === undefined ? '' : ', error="invalid_token"'

  return `Bearer resource_metadata="${metadata}"${problem}`
}
