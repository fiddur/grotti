import type { Entered, PasskeyDoor } from '@grotti/shared'

import { startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser'

import { ask, isRefused, problemIn } from '../api.ts'

type RegistrationOptions = Parameters<typeof startRegistration>[0]['optionsJSON']

type SignInOptions = Parameters<typeof startAuthentication>[0]['optionsJSON']

export const signInWithPasskey = async (): Promise<void> => {
  const optionsJSON = await ask<SignInOptions>('POST', '/api/auth/passkey/sign-in/options', {})
  const response = await startAuthentication({ optionsJSON })
  await ask('POST', '/api/auth/passkey/sign-in', { response })
}

export const makePasskey = async (door: PasskeyDoor, passkey_name: string): Promise<Entered> => {
  const optionsJSON = await ask<RegistrationOptions>('POST', '/api/auth/passkey/register/options', door)
  const response = await startRegistration({ optionsJSON })

  return ask('POST', '/api/auth/passkey/register', { door, response, passkey_name })
}

const systems = ['Android', 'iPhone', 'iPad', 'Mac', 'Windows', 'Linux', 'CrOS'] as const

const browsers = [
  { mark: 'Firefox', name: 'Firefox' },
  { mark: 'Edg', name: 'Edge' },
  { mark: 'Chrome', name: 'Chrome' },
  { mark: 'Safari', name: 'Safari' },
] as const

export const deviceName = (): string => {
  const { userAgent } = navigator
  const system = systems.find((one) => userAgent.includes(one))
  const browser = browsers.find(({ mark }) => userAgent.includes(mark))?.name

  return [browser, system].filter((part) => part !== undefined).join(', ') || 'Passkey'
}

const wasCancelled = (failure: unknown): boolean =>
  failure instanceof Error &&
  (failure instanceof WebAuthnError || ['NotAllowedError', 'AbortError'].includes(failure.name))

export const passkeyProblem: typeof problemIn = (failure, say, special) => {
  if (failure instanceof WebAuthnError && failure.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
    return say('passkey_exists')
  }
  if (!isRefused(failure) && wasCancelled(failure)) return say('passkey_cancelled')

  return problemIn(failure, say, { bad_request: 'passkey_rejected', ...special })
}
