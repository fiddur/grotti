import type { RefusalCode } from '@grotti/shared'

import { refusals } from '@grotti/shared'

export interface Refusal {
  error: RefusalCode
  message?: string
}

interface Refused extends Error {
  refusal: Refusal
}

export const refused = (error: RefusalCode, message?: string): Refused =>
  Object.assign(new Error(message ?? error), {
    refusal: { error, ...(message === undefined ? {} : { message }) },
  })

const isRefused = (failure: unknown): failure is Refused => failure instanceof Error && 'refusal' in failure

export const refusalIn = (failure: unknown): Refusal | undefined =>
  isRefused(failure) ? failure.refusal : undefined

export const statusOf = ({ error }: Refusal): number => refusals[error]
