import type {
  ConnectAnswer,
  ConnectBack,
  ConnectDecision,
  InputOf,
  OperationName,
  OutputOf,
} from '@grotti/shared'

import { requestFor } from '@grotti/shared'

interface Unanswered extends Error {
  status: number
}

const ask = async (url: string, method: string, body?: string) => {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    ...(body === undefined ? {} : { body, headers: { 'content-type': 'application/json' } }),
  })
  if (!response.ok) {
    throw Object.assign(new Error(`${url.split('?')[0]} answered ${response.status}`), {
      status: response.status,
    })
  }

  return response.json()
}

const isUnanswered = (failure: unknown): failure is Unanswered =>
  failure instanceof Error && 'status' in failure

export const statusOf = (failure: unknown): number | undefined =>
  isUnanswered(failure) ? failure.status : undefined

export const call = async <Name extends OperationName>(
  name: Name,
  input: InputOf<Name>,
): Promise<OutputOf<Name>> => {
  const { method, url, body } = requestFor(name, input)

  return ask(url, method, body)
}

export const api = {
  getVersion: () => call('get_version', {}),
  getChangelog: () => call('get_changelog', {}),
  readConnectRequest: (query: string): Promise<ConnectAnswer> => ask(`/oauth/request?${query}`, 'GET'),
  decideConnectRequest: (decision: ConnectDecision): Promise<ConnectBack> =>
    ask('/oauth/decision', 'POST', JSON.stringify(decision)),
}
