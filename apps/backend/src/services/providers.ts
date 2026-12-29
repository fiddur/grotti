import type { ProviderKey } from '@grotti/shared'

import * as oauth from 'oauth4webapi'

import type { Deps } from '../deps.ts'
import type { Profile } from './ways.ts'

import { digestOf } from '../tokens.ts'
import { secretOf, settingsOf } from './settings.ts'
import { GOOGLE, ownService } from './ways.ts'

const GOOGLE_ISSUER = 'https://accounts.google.com'

const PATIENCE = 10_000

const SECONDS_APART = 60

export interface Provider {
  key: ProviderKey
  provider: string
  issuer: URL
  client: oauth.Client
  secret: string
  redirect_uri: string
}

type AsksWith = Pick<Deps, 'db' | 'key' | 'fetch'>

const chosen = (deps: Pick<Deps, 'db' | 'key'>, key: ProviderKey) => {
  const settings = settingsOf(deps.db)

  return key === GOOGLE
    ? {
        on: settings.google_on,
        provider: GOOGLE,
        issuer: GOOGLE_ISSUER,
        client_id: settings.google_client_id,
        secret: secretOf(deps, 'google_client_secret'),
      }
    : {
        on: settings.oidc_on,
        provider: ownService(settings.oidc_address ?? ''),
        issuer: settings.oidc_address,
        client_id: settings.oidc_client_id,
        secret: secretOf(deps, 'oidc_client_secret'),
      }
}

export const redirectUriOf = (address: string, key: ProviderKey): string =>
  `${address}/api/auth/${key}/callback`

export const providerOf = (deps: Pick<Deps, 'db' | 'key'>, key: ProviderKey): Provider | undefined => {
  const { on, provider, issuer, client_id, secret } = chosen(deps, key)
  const { address } = settingsOf(deps.db)
  if (!on || issuer === null || client_id === null || secret === undefined || address === null) {
    return undefined
  }

  return {
    key,
    provider,
    issuer: new URL(issuer),
    client: { client_id, [oauth.clockTolerance]: SECONDS_APART },
    secret,
    redirect_uri: redirectUriOf(address, key),
  }
}

const asking = ({ fetch }: AsksWith, { issuer }: Provider) => ({
  [oauth.customFetch]: fetch,
  [oauth.allowInsecureRequests]: issuer.protocol === 'http:',
  signal: () => AbortSignal.timeout(PATIENCE),
})

const discover = async (deps: AsksWith, provider: Provider): Promise<oauth.AuthorizationServer> =>
  oauth.processDiscoveryResponse(
    provider.issuer,
    await oauth.discoveryRequest(provider.issuer, asking(deps, provider)),
  )

const nonceFrom = (verifier: string): string => digestOf(`nonce ${verifier}`)

export const newVerifier = (): string => oauth.generateRandomCodeVerifier()

export const addressToAsk = async (
  deps: AsksWith,
  provider: Provider,
  { state, verifier }: { state: string; verifier: string },
): Promise<string> => {
  const { authorization_endpoint } = await discover(deps, provider)
  if (authorization_endpoint === undefined) throw new Error('The service has no page to sign in on')

  const url = new URL(authorization_endpoint)
  const asked = {
    client_id: provider.client.client_id,
    redirect_uri: provider.redirect_uri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce: nonceFrom(verifier),
    code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    ...(provider.key === GOOGLE ? { prompt: 'select_account' } : {}),
  }
  for (const [name, value] of Object.entries(asked)) url.searchParams.set(name, value)

  return url.href
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 200) : null

const nameIn = (claim: unknown): string | null => {
  const name = text(claim)

  return name?.includes('@') ? null : name
}

const MOST_IN_ADDRESS = 2000

const addressIn = (claim: unknown): string | null =>
  typeof claim === 'string' && claim.length <= MOST_IN_ADDRESS && URL.canParse(claim) ? claim : null

interface Claims {
  sub: string
  email?: unknown
  email_verified?: unknown
  name?: unknown
  preferred_username?: unknown
  picture?: unknown
}

const profileIn = (provider: Provider, { sub, email, email_verified, ...claims }: Claims): Profile => ({
  provider: provider.provider,
  subject: sub,
  email: email_verified === false ? null : text(email),
  name: nameIn(claims.name) ?? nameIn(claims.preferred_username),
  picture: provider.key === GOOGLE ? addressIn(claims.picture) : null,
})

const REFUSED_CLIENT = 401

const askForTokens = async (
  deps: AsksWith,
  provider: Provider,
  service: oauth.AuthorizationServer,
  { answer, verifier }: { answer: URLSearchParams; verifier: string },
): Promise<Response> => {
  const { client, secret, redirect_uri } = provider
  const ask = (authentication: oauth.ClientAuth) =>
    oauth.authorizationCodeGrantRequest(
      service,
      client,
      authentication,
      answer,
      redirect_uri,
      verifier,
      asking(deps, provider),
    )
  const takes = service.token_endpoint_auth_methods_supported ?? ['client_secret_basic']
  if (!takes.includes('client_secret_basic')) return ask(oauth.ClientSecretPost(secret))

  const response = await ask(oauth.ClientSecretBasic(secret))

  return response.status === REFUSED_CLIENT && takes.includes('client_secret_post')
    ? ask(oauth.ClientSecretPost(secret))
    : response
}

export const profileFrom = async (
  deps: AsksWith,
  provider: Provider,
  { answer, state, verifier }: { answer: URLSearchParams; state: string; verifier: string },
): Promise<Profile> => {
  const { client } = provider
  const service = await discover(deps, provider)
  const tokens = await oauth.processAuthorizationCodeResponse(
    service,
    client,
    await askForTokens(deps, provider, service, {
      answer: oauth.validateAuthResponse(service, client, answer, state),
      verifier,
    }),
    { expectedNonce: nonceFrom(verifier), requireIdToken: true },
  )
  const claims = oauth.getValidatedIdTokenClaims(tokens)
  if (claims === undefined) throw new Error('The service did not say who it was')

  const said = profileIn(provider, claims)
  if ((said.email !== null && said.name !== null) || service.userinfo_endpoint === undefined) return said

  const more = profileIn(
    provider,
    await oauth.processUserInfoResponse(
      service,
      client,
      claims.sub,
      await oauth.userInfoRequest(service, client, tokens.access_token, asking(deps, provider)),
    ),
  )

  return {
    ...said,
    email: said.email ?? more.email,
    name: said.name ?? more.name,
    picture: said.picture ?? more.picture,
  }
}
