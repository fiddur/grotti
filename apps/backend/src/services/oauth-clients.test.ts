import { count, eq } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'

import { connection, oauthClient } from '../db/schema.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { clientOf, isSameRedirect, mayRedirectTo, PHONE, registerClient, siteOf } from './oauth-clients.ts'

const DOCUMENT = 'https://assistant.example/client.json'

const answering = (document: unknown, status = 200) =>
  vi.fn(async () => ({ status, body: JSON.stringify(document) }))

const idOf = (registered: ReturnType<typeof registerClient>) => ('id' in registered ? registered.id : '')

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
    'search-ms:query=x',
    'ms-word:ofe|u|https://evil.example/a.docx',
    'ms-settings://x',
    'mailto:elin@example.org',
    'mailto:/elin@example.org',
    'tel://112',
    'sms://112',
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
    expect(await clientOf(deps, idOf(client))).toEqual(client)
    expect(await clientOf(deps, 'app_made-up')).toBeUndefined()
  })

  it('are named after their site when they give no name', () => {
    const named = (redirect_uri: string) => registerClient(testDeps(), { redirect_uris: [redirect_uri] })

    expect(named('https://byggvir.example/back')).toMatchObject({ name: 'byggvir.example' })
    expect(named('cursor://oauth/back')).toMatchObject({ name: 'cursor' })
  })

  it.each([
    [undefined, 'invalid_client_metadata'],
    [{ client_name: 1, redirect_uris: ['https://byggvir.example/back'] }, 'invalid_client_metadata'],
    [{}, 'invalid_redirect_uri'],
    [{ redirect_uris: [] }, 'invalid_redirect_uri'],
    [{ redirect_uris: ['http://byggvir.example/back'] }, 'invalid_redirect_uri'],
  ])('are refused with %j', (body, error) => {
    expect(registerClient(testDeps(), body)).toEqual({ error })
  })

  it.each(['registered', 'described'])(
    'make room for a new one that is %s, but never where someone is connected',
    async (way) => {
      const deps = testDeps({}, { ask_outside: answering(described) })
      const redirect_uris = ['https://byggvir.example/back']
      const connected = idOf(registerClient(deps, { redirect_uris }))
      const { id } = makeApp(deps, makePerson(deps, 'Olle Ek'), { rights: [] })
      deps.db.update(connection).set({ client_id: connected }).where(eq(connection.id, id)).run()
      const created_at = '2099-01-01'
      deps.db.transaction(() => {
        for (let number = 0; number < 1999; number += 1) {
          deps.db
            .insert(oauthClient)
            .values({ id: `app_${number}`, name: '', redirect_uris, created_at })
            .run()
        }
      })
      if (way === 'registered') registerClient(deps, { redirect_uris })
      else await clientOf(deps, DOCUMENT)

      expect(deps.db.select({ total: count() }).from(oauthClient).get()?.total).toBe(1901)
      expect(await clientOf(deps, connected)).toMatchObject({ id: connected })
    },
  )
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
