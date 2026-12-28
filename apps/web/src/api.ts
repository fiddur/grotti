import type {
  InputOf,
  OperationName,
  OutputOf,
  Refusal,
  RefusalCode,
  Say,
  SignInState,
  TextKey,
  Written,
} from '@grotti/shared'

import { refusals, requestFor, requestWith } from '@grotti/shared'

import type { Waiting } from './copy/waiting.ts'

export const SIGNED_OUT = 'grotti_signed_out'

export const ANSWERED = 'grotti_answered'

const PATIENCE = 30 * 1000

export interface Refused extends Error {
  refusal: Refusal
}

const isRefusalCode = (value: unknown): value is RefusalCode =>
  typeof value === 'string' && Object.hasOwn(refusals, value)

export const isRefused = (failure: unknown): failure is Refused =>
  failure instanceof Error && 'refusal' in failure

export const gone = (): Refused =>
  Object.assign(new Error('It is not there any more'), { refusal: { error: 'not_found' as const } })

export const codeOf = (failure: unknown): RefusalCode | undefined =>
  isRefused(failure) ? failure.refusal.error : undefined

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
    signal: AbortSignal.timeout(PATIENCE),
    ...(body === undefined ? {} : { body, headers: { 'content-type': 'application/json' } }),
  })
  globalThis.dispatchEvent(new CustomEvent(ANSWERED, { detail: response.headers.get('date') }))
  if (!response.ok) {
    const refusal = await refusalFrom(response)
    if (refusal.error === 'not_signed_in') globalThis.dispatchEvent(new Event(SIGNED_OUT))

    throw Object.assign(new Error(`${url.split('?')[0]} answered ${response.status}`), { refusal })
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

const TRIES = 5

export const insisting = async <Result>(act: () => Promise<Result>, tries = TRIES): Promise<Result> => {
  try {
    return await act()
  } catch (failure) {
    if (codeOf(failure) !== 'conflict' || tries === 1) throw failure

    return insisting(act, tries - 1)
  }
}

export const signInState = (): Promise<SignInState> => ask('GET', '/api/auth/state')

export const send = async ({ operation, input, id, made_at, seen }: Waiting): Promise<Written> => {
  const { method, url, body } = requestWith(operation, { ...input, change: { id, made_at, seen } })

  return answerTo(method, url, body)
}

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
