import { describe, expect, it } from 'vitest'

import type { Mail } from './mail.ts'

import { openHouse, whoMay } from '../testing/house.ts'
import { putSetting, settingsOf } from './settings.ts'

const emailOn = { email_on: true, email_server: 'mail.example.org', email_sender: 'grotti@example.org' }

const openServer = () => {
  const mails: Mail[] = []
  const house = openHouse({
    send_mail: (_server, mail) => {
      mails.push(mail)

      return Promise.resolve()
    },
  })
  const { ask, sten } = house

  return {
    ...house,
    mails,
    setDefault: (default_lang: 'auto' | 'sv' | 'en') =>
      ask(sten, 'update_server_settings', { ...emailOn, default_lang }),
  }
}

describe('the language of a person', () => {
  it('is that of their device until someone chooses one', async () => {
    const { ask, elin } = openServer()

    expect(await ask(elin, 'get_me', {})).toMatchObject({ lang: 'sv', lang_from: 'device' })
  })

  it('is the default of the server for those who have not chosen', async () => {
    const { ask, elin, maja, setDefault } = openServer()
    await ask(maja, 'update_me', { lang: 'sv' })
    await setDefault('en')
    expect(await ask(elin, 'get_me', {})).toMatchObject({ lang: 'en', lang_from: 'server' })
    expect(await ask(maja, 'get_me', {})).toMatchObject({ lang: 'sv', lang_from: 'person' })

    expect(await ask(maja, 'update_me', { lang: 'auto' })).toMatchObject({ lang: 'en', lang_from: 'server' })
    await setDefault('auto')
    expect(await ask(maja, 'get_me', {})).toMatchObject({ lang: 'sv', lang_from: 'device' })
  })

  it('stays when they only change their name', async () => {
    const { ask, elin } = openServer()
    await ask(elin, 'update_me', { lang: 'en' })

    expect(await ask(elin, 'update_me', { name: 'Elin Lind' })).toMatchObject({
      name: 'Elin Lind',
      lang: 'en',
      lang_from: 'person',
    })
  })

  it('is what the server writes to them in, and names what it makes for them in', async () => {
    const { ask, elin, sten, household_id, mails, setDefault } = openServer()
    await setDefault('en')
    await ask(elin, 'create_invite', { to: 'household', household_id, email: 'olle@example.org' })
    await ask(sten, 'send_test_email', { to: 'sten@example.org' })
    const { sections } = await ask(elin, 'create_household', { name: 'Stugan' })

    expect(mails.map(({ subject }) => subject)).toEqual([
      'Elin Ek wants you in the household Ekbacken',
      'Email from Grotti works',
    ])
    expect(sections[0]?.name).toBe('Fruit and vegetables')
  })
})

describe('the default language of the server', () => {
  it('is chosen by the superadmin', async () => {
    expect(await whoMay('update_server_settings', () => ({ default_lang: 'sv' }))).toEqual({
      runs: 'not_allowed',
      member: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'yes',
    })
  })

  it('is nothing when this version does not speak the one that was saved', () => {
    const { db } = openServer()
    putSetting(db, 'default_lang', '"tlh"')

    expect(settingsOf(db).default_lang).toBe('auto')
  })
})
