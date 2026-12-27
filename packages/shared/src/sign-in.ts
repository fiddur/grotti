import type { Lang } from './lang.ts'
import type { WhoCanJoin } from './types.ts'

export interface SignInState {
  needs_setup: boolean
  signed_in: boolean
  name: string
  address: string | null
  who_can_join: WhoCanJoin
  google: boolean
  oidc: string | null
  sends_email: boolean
  offers_android_app: boolean
}

export const providerKeys = ['google', 'oidc'] as const

export type ProviderKey = (typeof providerKeys)[number]

export type PasskeyDoor =
  | { for: 'setup'; code: string; name: string; address: string; lang: Lang }
  | { for: 'join'; token: string; name: string; lang: Lang }
  | { for: 'sign_up'; name: string; lang: Lang }
  | { for: 'add' }

export type ProviderDoor =
  | { for: 'sign_in'; lang: Lang; next?: string }
  | { for: 'join'; token: string; name?: string; lang: Lang }
  | { for: 'sign_up'; name?: string; lang: Lang; next?: string }
  | { for: 'add'; lang: Lang }

export const signInProblems = [
  'provider_off',
  'provider_failed',
  'not_linked',
  'taken',
  'paused',
  'invite_gone',
  'nobody_can_join',
  'not_signed_in',
] as const

export type SignInProblem = (typeof signInProblems)[number]

export interface Entered {
  household_id: string | null
  list_id: string | null
}

const PATH_HERE = /^\/(?![/\\])[^\s\\\p{Cc}]*$/u

export const localPath = (wanted: string | null | undefined): string =>
  wanted !== null && wanted !== undefined && PATH_HERE.test(wanted) ? wanted : '/'
