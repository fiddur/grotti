import type { InputOf, OperationName, OutputOf, Refusal, RefusalCode, Say, TextKey } from '@grotti/shared'

import { refusals, requestFor } from '@grotti/shared'

export interface Refused extends Error {
  refusal: Refusal
}

const isRefusalCode = (value: unknown): value is RefusalCode =>
  typeof value === 'string' && Object.hasOwn(refusals, value)

export const isRefused = (failure: unknown): failure is Refused =>
  failure instanceof Error && 'refusal' in failure

const refusalFrom = async (response: Response): Promise<Refusal> => {
  const body: unknown = await response.json().catch(() => null)
  const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined
  const message =
    typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
      ? { message: body.message }
      : {}

  return { error: isRefusalCode(error) ? error : 'failed', ...message }
}

const answerTo = async (method: string, url: string, body: string | undefined) => {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    ...(body === undefined ? {} : { body, headers: { 'content-type': 'application/json' } }),
  })
  if (!response.ok) {
    throw Object.assign(new Error(`${url} answered ${response.status}`), {
      refusal: await refusalFrom(response),
    })
  }

  return response.json()
}

export const call = async <Name extends OperationName>(
  name: Name,
  input: InputOf<Name>,
): Promise<OutputOf<Name>> => {
  const { method, url, body } = requestFor(name, input)

  return answerTo(method, url, body)
}

export const ask = async <Answer>(
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  body?: object,
): Promise<Answer> => answerTo(method, url, body === undefined ? undefined : JSON.stringify(body))

export type Problems = Partial<Record<RefusalCode, TextKey>>

const usual: Problems = {
  bad_request: 'problem_bad_request',
  not_signed_in: 'problem_not_signed_in',
  not_allowed: 'problem_not_allowed',
  not_found: 'problem_not_found',
  conflict: 'problem_conflict',
  too_many: 'problem_too_many',
}

export const problemIn = (failure: unknown, say: Say, special: Problems = {}): string => {
  if (!isRefused(failure)) return say('problem_offline')
  const { error } = failure.refusal

  return say(special[error] ?? usual[error] ?? 'problem_failed')
}
