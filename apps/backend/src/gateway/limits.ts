import type { FastifyRequest } from 'fastify'

import type { Deps } from '../deps.ts'

import { refused } from '../refusal.ts'
import { networkOf } from '../services/attempts.ts'

const MOST_REQUESTS = 120

const REQUEST_MINUTES = 10

const MOST_WRONG_CODES = 10

const CODE_MINUTES = 15

const tooMany = () => refused('too_many', 'Too many attempts. Try again in a while')

export const limitSignIns = ({ attempts }: Pick<Deps, 'attempts'>, { ip }: FastifyRequest): void => {
  if (attempts.add(`sign-in ${networkOf(ip)}`, REQUEST_MINUTES) > MOST_REQUESTS) throw tooMany()
}

export const limitCodes = <Answer>(
  { attempts }: Pick<Deps, 'attempts'>,
  { ip }: FastifyRequest,
  tryCode: () => Answer | undefined,
): Answer => {
  const key = `code ${networkOf(ip)}`
  if (attempts.count(key) >= MOST_WRONG_CODES) throw tooMany()

  const answer = tryCode()
  if (answer === undefined) {
    attempts.add(key, CODE_MINUTES)
    throw refused('not_allowed', 'That is not the code')
  }

  return answer
}
