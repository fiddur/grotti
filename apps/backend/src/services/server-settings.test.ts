import type { InputOf } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import type { Mail } from './mail.ts'

import { connection, passkey } from '../db/schema.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp } from '../testing/people.ts'
import { oldestApp } from '../version.ts'
import { saveSecret, settingsOf } from './settings.ts'

const openServer = (overrides: Parameters<typeof openHouse>[0] = {}) => {
  const house = openHouse(overrides)
  const { deps, db, ask, answerTo, sten } = house
  db.insert(passkey)
    .values({
      id: 'laptop',
      account_id: sten.id,
      credential_id: 'laptop',
      rp_id: 'grotti.example.org',
      public_key: '',
      name: 'Laptop',
      created_at: '2026-12-27T12:00:00Z',
    })
    .run()

  return {
    ...house,
    set: (input: InputOf<'update_server_settings'>) => ask(sten, 'update_server_settings', input),
    answer: (input: InputOf<'update_server_settings'>) => answerTo(sten, 'update_server_settings', input),
    keepSecret: () => {
      saveSecret(deps, 'google_client_secret', 'secret')
      saveSecret(deps, 'oidc_client_secret', 'secret')
    },
  }
}

describe('the settings of the server', () => {
  it('keep what is left out, and an empty text is nothing', async () => {
    const { set } = openServer()
    await set({ name: 'Kvarnen', email_server: 'mail.example.org', who_can_join: 'anyone' })

    expect(await set({ email_server: '' })).toMatchObject({
      name: 'Kvarnen',
      address: 'https://grotti.example.org',
      who_can_join: 'anyone',
      email_server: null,
      byggvir_on: true,
    })
  })

  it('say who runs the server and where to ask, or nothing', async () => {
    const { set, answer } = openServer()
    expect(await set({})).toMatchObject({ run_by: '', contact_email: '' })
    expect(await set({ run_by: ' Sten Ek ', contact_email: ' sten@example.org ' })).toMatchObject({
      run_by: 'Sten Ek',
      contact_email: 'sten@example.org',
    })
    for (const contact_email of ['sten', 'sten@', 'a b@example.org', 'a@b@example.org']) {
      expect([contact_email, await answer({ contact_email })]).toEqual([contact_email, 'bad_request'])
    }
    expect(await set({ run_by: '', contact_email: '' })).toMatchObject({ run_by: '', contact_email: '' })
  })

  it('list each Byggvir once, by the name of its server', async () => {
    const { set, answer } = openServer()
    const written = [
      'https://byggvir.example/',
      'https://Byggvir.example/recept|a',
      'https://byggvir.example:8443',
    ]

    expect(await set({ byggvir_addresses: written })).toMatchObject({
      byggvir_addresses: ['https://byggvir.example', 'https://byggvir.example:8443'],
    })
    expect(await answer({ byggvir_addresses: ['mailto:byggvir@example.org'] })).toBe('bad_request')
  })

  it('turn on only what has all it needs', async () => {
    const { set, answer, keepSecret } = openServer()
    expect(await answer({ google_on: true, google_client_id: 'grotti' })).toBe('conflict')
    expect(await answer({ email_on: true, email_server: 'mail.example.org' })).toBe('conflict')
    keepSecret()
    expect(await answer({ google_on: true })).toBe('conflict')
    expect(await answer({ google_on: true, google_client_id: 'grotti' })).toBe('yes')
    expect(await answer({ google_client_id: '' })).toBe('conflict')
    expect(await answer({ oidc_on: true, oidc_name: 'Ekens id', oidc_client_id: 'grotti' })).toBe('conflict')
    expect(await set({ google_on: false, google_client_id: '' })).toMatchObject({ google_client_id: null })
  })

  it('has an address that is only the name of the server', async () => {
    const { set, answer } = openServer()
    expect(await answer({ address: 'https://grotti.example.org/lists' })).toBe('bad_request')
    expect((await set({ address: 'https://Grotti.example.org/' })).address).toBe('https://grotti.example.org')
  })

  it('never lock out the one who changes them, except by moving', async () => {
    const { db, ask, set, answer, keepSecret, sten } = openServer()
    keepSecret()
    await set({ google_on: true, google_client_id: 'grotti' })
    db.delete(passkey).run()
    db.$client
      .prepare(
        "insert into identity (provider, subject, account_id, created_at) values ('google', 'me', ?, ?)",
      )
      .run(sten.id, '2026-12-27T12:00:00Z')

    expect(await answer({ google_on: false })).toBe('conflict')
    expect(settingsOf(db).google_on).toBe(true)
    expect(await answer({ address: 'https://new.example.org' })).toBe('yes')
    const { url } = await ask(sten, 'make_sign_in_link', { account_id: sten.id })
    expect(url.startsWith('https://new.example.org/sign-in/link#')).toBe(true)
  })

  it('show which phones have an app that is too old', async () => {
    const { deps, db, ask, elin, maja, sten } = openServer()
    makeApp(deps, elin, { kind: 'phone', rights: [] })
    db.update(connection).set({ app_version: '0.0.1' }).run()
    makeApp(deps, maja, { kind: 'phone', rights: [] })
    makeApp(deps, maja, { kind: 'app', rights: [] })
    const { phones } = await ask(sten, 'get_server_settings', {})

    expect(oldestApp).not.toBe('0.0.1')
    expect(phones).toMatchObject([
      { name: 'Elin Ek', can_sync: false },
      { name: 'Maja Ek', can_sync: true },
    ])
  })
})

describe('the test email', () => {
  const settings = { email_on: true, email_server: 'mail.example.org', email_sender: 'grotti@example.org' }

  it('goes to the address that was given', async () => {
    const sent: Mail[] = []
    const { answerTo, set, sten } = openServer({
      send_mail: (_server, mail) => {
        sent.push(mail)

        return Promise.resolve()
      },
    })
    expect(await answerTo(sten, 'send_test_email', { to: 'sten@example.org' })).toBe('conflict')
    await set(settings)
    expect(await answerTo(sten, 'send_test_email', {})).toBe('bad_request')
    expect(await answerTo(sten, 'send_test_email', { to: 'sten@example.org' })).toBe('yes')
    expect(sent).toMatchObject([{ to: 'sten@example.org', subject: 'Mejlen från Grotti fungerar' }])
  })

  it('says what the mail server answered when it fails', async () => {
    const { ask, set, sten } = openServer({
      send_mail: () => Promise.reject(new Error('535 Wrong password')),
    })
    await set(settings)

    await expect(ask(sten, 'send_test_email', { to: 'sten@example.org' })).rejects.toMatchObject({
      refusal: { error: 'other_server_failed', message: '535 Wrong password' },
    })
  })
})
