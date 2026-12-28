import type { Lang } from './lang.ts'
import type { WhoCanJoin } from './types.ts'

export interface SignInState {
  needs_setup: boolean
  signed_in: boolean
  name: string
  address: string | null
  run_by?: string
  contact_email?: string
  who_can_join: WhoCanJoin
  google: boolean
  oidc: string | null
  sends_email: boolean
  offers_ica: boolean
  offers_android_app: boolean
  android_app_id: string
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
  | { for: 'join'; token: string; name?: string; lang: Lang; next?: string }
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

export interface WebPlace {
  origin: string
  protocol: string
  hostname: string
}

export type Move = 'stays' | 'moves' | 'moves_with_passkeys' | 'needs_https' | 'passkey_needs_name'

export const isNumber = (hostname: string): boolean => /^[\d.]+$|^\[/.test(hostname)

const isThisComputer = ({ hostname }: WebPlace): boolean => hostname === 'localhost'

export const moveTo = (here: WebPlace, from: WebPlace | null): Move => {
  if (from === null || from.origin === here.origin) return 'stays'
  if (isNumber(here.hostname)) return 'passkey_needs_name'
  if (here.protocol !== 'https:' && !(isThisComputer(here) && isThisComputer(from))) return 'needs_https'

  return here.hostname === from.hostname ? 'moves_with_passkeys' : 'moves'
}
