import { count } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'

import { oauthClient } from '../db/schema.ts'
import { testDeps } from '../testing/harness.ts'
import { clientOf, isSameRedirect, mayRedirectTo, PHONE, registerClient, siteOf } from './oauth-clients.ts'

const DOCUMENT = 'https://assistant.example/client.json'

const answering = (document: unknown, status = 200) =>
  vi.fn(async () => ({ status, body: JSON.stringify(document) }))

const described = {
  client_id: DOCUMENT,
  client_name: 'Assistant',
  redirect_uris: ['https://assistant.example/back'],
}

describe('where an app may send people back', () => {
  it.each([
    'https://byggvir.example/oauth/back',
    'http://localhost:4711/back',
    'http://127.0.0.1/back',
    'http://[::1]:80/back',
    'io.github.fiddur.grotti:/signed-in',
    'cursor://anysphere.cursor/oauth',
  ])('%s is fine', (address) => {
    expect(mayRedirectTo(address)).toBe(true)
  })

  it.each([
    'http://byggvir.example/back',
    'https://byggvir.example/back#part',
    'https://user:secret@byggvir.example/back',
    'javascript:alert(1)',
    'data:text/html,hello',
    'file:///etc/passwd',
    'back',
    '',
  ])('%s is not', (address) => {
    expect(mayRedirectTo(address)).toBe(false)
  })

  it('is one of the addresses that the app gave, except for the port on the same machine', () => {
    expect(isSameRedirect('https://a.example/back', 'https://a.example/back')).toBe(true)
    expect(isSameRedirect('https://a.example/back', 'https://a.example/back/')).toBe(false)
    expect(isSameRedirect('https://a.example/back', 'https://a.example:444/back')).toBe(false)
    expect(isSameRedirect('http://localhost/back', 'http://localhost:4711/back')).toBe(true)
    expect(isSameRedirect('http://127.0.0.1:1/back', 'http://127.0.0.1:2/back')).toBe(true)
    expect(isSameRedirect('http://localhost/back', 'http://127.0.0.1/back')).toBe(false)
    expect(isSameRedirect('http://localhost/back', 'http://localhost/other')).toBe(false)
    expect(isSameRedirect('http://localhost/back', 'http://localhost/back?to=1')).toBe(false)
    expect(isSameRedirect('http://localhost/back', 'http://localhost@evil.example/back')).toBe(false)
  })

  it('names the site, and nothing for an app on the device', () => {
    expect(siteOf('https://byggvir.example/oauth/back')).toBe('byggvir.example')
    expect(siteOf('http://localhost:4711/back')).toBeNull()
    expect(siteOf('cursor://byggvir.example/oauth')).toBeNull()
  })
})

describe('apps that register', () => {
  it('get an id that is known from then on', async () => {
    const deps = testDeps()
    const client = registerClient(deps, {
      client_name: ' Bygg\u202Evir ',
      redirect_uris: ['https://byggvir.example/back'],
      logo_uri: 'https://byggvir.example/logo.png',
    })

    expect(client).toMatchObject({ name: 'Byggvir', redirect_uris: ['https://byggvir.example/back'] })
    expect(await clientOf(deps, client?.id ?? '')).toEqual(client)
    expect(await clientOf(deps, 'app_made-up')).toBeUndefined()
  })

  it('are named after their site when they give no name', () => {
    const named = (redirect_uri: string) =>
      registerClient(testDeps(), { redirect_uris: [redirect_uri] })?.name

    expect(named('https://byggvir.example/back')).toBe('byggvir.example')
    expect(named('cursor://oauth/back')).toBe('cursor')
  })

  it.each([undefined, {}, { redirect_uris: [] }, { redirect_uris: ['http://byggvir.example/back'] }])(
    'are refused with %j',
    (body) => {
      expect(registerClient(testDeps(), body)).toBeUndefined()
    },
  )

  it('make room for new ones when there are too many', () => {
    const deps = testDeps()
    deps.db.transaction(() => {
      for (let number = 0; number < 2001; number += 1) {
        registerClient(deps, { redirect_uris: ['https://byggvir.example/back'] })
      }
    })

    expect(deps.db.select({ total: count() }).from(oauthClient).get()?.total).toBeLessThanOrEqual(2000)
  })
})

describe('apps that are described at their own address', () => {
  it('are read once in ten minutes', async () => {
    let time = Date.parse('2026-12-27T12:00:00Z')
    const ask_outside = answering(described)
    const deps = testDeps({}, { ask_outside, now: () => new Date(time) })
    const client = {
      id: DOCUMENT,
      name: 'Assistant',
      redirect_uris: described.redirect_uris,
      described_by: 'assistant.example',
      is_phone: false,
    }

    expect(await clientOf(deps, DOCUMENT)).toEqual(client)
    expect(await clientOf(deps, DOCUMENT)).toMatchObject(client)
    expect(ask_outside).toHaveBeenCalledTimes(1)

    time += 11 * 60 * 1000
    await clientOf(deps, DOCUMENT)
    expect(ask_outside).toHaveBeenCalledTimes(2)
  })

  it.each([
    [{ ...described, client_id: 'https://other.example/client.json' }, 200],
    [{ ...described, redirect_uris: ['http://assistant.example/back'] }, 200],
    [described, 404],
    ['not a description', 200],
  ])('are unknown when the document is wrong: %j %i', async (document, status) => {
    const deps = testDeps({}, { ask_outside: answering(document, status) })

    expect(await clientOf(deps, DOCUMENT)).toBeUndefined()
  })

  it.each([
    'http://assistant.example/client.json',
    'https://assistant.example/',
    'https://assistant.example/client.json#part',
    'https://user@assistant.example/client.json',
    'https://assistant.example/a/../client.json',
    'made-up',
  ])('are never asked for at %s', async (id) => {
    const ask_outside = answering({ ...described, client_id: id })

    expect(await clientOf(testDeps({}, { ask_outside }), id)).toBeUndefined()
    expect(ask_outside).not.toHaveBeenCalled()
  })
})

it('knows Grotti’s own app without asking', async () => {
  expect(await clientOf(testDeps(), 'grotti-android')).toBe(PHONE)
})
