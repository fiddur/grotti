import type { PasskeyDoor } from '@grotti/shared'
import type { FastifyInstance, InjectOptions } from 'fastify'

import { createAuthenticator } from './authenticator.ts'

export const openBrowser = (app: FastifyInstance, origin = 'http://localhost:3000') => {
  const cookies = new Map<string, string>()

  const ask = async (
    method: 'DELETE' | 'GET' | 'POST' | 'PUT' | 'PATCH',
    url: string,
    body?: object,
    headers = {},
  ) => {
    const asked: InjectOptions = {
      method,
      url,
      headers: {
        host: new URL(origin).host,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        'sec-fetch-site': 'same-origin',
        ...headers,
      },
      ...(body === undefined ? {} : { payload: body }),
    }
    const answer = await app.inject(asked)
    for (const { name, value } of answer.cookies) {
      if (value === '') cookies.delete(name)
      else cookies.set(name, value)
    }

    return {
      status: answer.statusCode,
      body: answer.headers['content-type']?.toString().includes('json') ? answer.json() : undefined,
      location: answer.headers.location,
      set_cookie: [answer.headers['set-cookie'] ?? []].flat(),
    }
  }

  const post = (url: string, body: object = {}) => ask('POST', url, body)

  const register = async (door: PasskeyDoor, authenticator = createAuthenticator(origin)) => {
    const options = await post('/api/auth/passkey/register/options', door)
    if (options.status !== 200) return { ...options, authenticator }
    const response = authenticator.register(options.body)

    return { ...(await post('/api/auth/passkey/register', { door, response })), authenticator }
  }

  const signIn = async (authenticator: ReturnType<typeof createAuthenticator>) => {
    const { body } = await post('/api/auth/passkey/sign-in/options')

    return post('/api/auth/passkey/sign-in', { response: authenticator.signIn(body) })
  }

  return { ask, post, register, signIn, cookies }
}
