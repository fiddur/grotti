import type { Deps } from '../deps.ts'

export interface Claims {
  sub: string
  email?: string
  email_verified?: boolean
  name?: string
  preferred_username?: string
  picture?: string
}

const pack = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

export const createSignInService = (
  issuer: string,
  client_id: string,
  { takes = ['client_secret_basic'], refuses }: { takes?: string[]; refuses?: 'basic' } = {},
) => {
  const held: { claims: Claims; more: Claims | undefined; asked: URLSearchParams; token: object } = {
    claims: { sub: 'someone' },
    more: undefined,
    asked: new URLSearchParams(),
    token: {},
  }
  const seen: { path: string; body: string; authorization: string | null }[] = []

  const answers: Record<string, () => object> = {
    '/.well-known/openid-configuration': () => ({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
      token_endpoint_auth_methods_supported: takes,
    }),
    '/token': () => {
      const now = Math.floor(Date.now() / 1000)
      const claims = {
        iss: issuer,
        aud: client_id,
        iat: now,
        exp: now + 300,
        nonce: held.asked.get('nonce'),
        ...held.claims,
        ...held.token,
      }

      return {
        access_token: 'access',
        token_type: 'bearer',
        id_token: `${pack({ alg: 'RS256' })}.${pack(claims)}.${pack({})}`,
      }
    },
    '/userinfo': () => held.more ?? held.claims,
  }

  const fetching: Deps['fetch'] = async (input, init) => {
    const request = new Request(input, init)
    const { pathname, origin } = new URL(request.url)
    const answer = origin === issuer ? answers[pathname] : undefined
    seen.push({
      path: pathname,
      body: await request.text(),
      authorization: request.headers.get('authorization'),
    })

    if (pathname === '/token' && refuses === 'basic' && request.headers.has('authorization')) {
      return Response.json({ error: 'invalid_client' }, { status: 401 })
    }

    return answer === undefined
      ? new Response('no', { status: 404 })
      : Response.json(answer(), { headers: { 'content-type': 'application/json' } })
  }

  return {
    fetching,
    seen,
    knows: (claims: Claims, more?: Claims) => {
      held.claims = claims
      held.more = more
    },
    lies: (token: object) => {
      held.token = token
    },
    approve: (url: string): string => {
      held.asked = new URL(url).searchParams
      const back = new URL(held.asked.get('redirect_uri') ?? '')
      back.search = new URLSearchParams({ code: 'the-code', state: held.asked.get('state') ?? '' }).toString()

      return `${back.pathname}${back.search}`
    },
  }
}
