import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'
import type { Mail, MailServer } from './mail.ts'

import { account, invite, list, listGuest, member } from '../db/schema.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { saveSecret, saveSettings } from './settings.ts'

const toHousehold = ({ household_id }: House) => ({ to: 'household' as const, household_id })

const toList = ({ list_id }: House) => ({ to: 'list' as const, list_id })

describe('who may invite', () => {
  it('is those who run the household, everyone who sees the list, and admins', async () => {
    expect(await whoMay('create_invite', toHousehold)).toEqual({
      runs: 'yes',
      member: 'not_allowed',
      guest: 'not_found',
      stranger: 'not_found',
    })
    expect(await whoMay('create_invite', toList)).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'yes',
      stranger: 'not_found',
    })
    expect(await whoMay('create_invite', () => ({ to: 'server' }))).toEqual({
      runs: 'not_allowed',
      member: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'yes',
    })
  })

  it('see the invitations that still work, and can stop them', async () => {
    const listed = { runs: 'yes', member: 'not_allowed', guest: 'not_found', stranger: 'not_found' }
    expect(await whoMay('list_invites', ({ household_id }) => ({ household_id }))).toEqual(listed)
    expect(
      await whoMay('revoke_invite', async (house) => ({
        invite_id: (await house.ask(house.elin, 'create_invite', toHousehold(house))).invite.id,
      })),
    ).toEqual(listed)
  })

  it('see only their own invitations to a list that they do not manage', async () => {
    const house = openHouse()
    const { ask, answerTo, elin, nils, list_id } = house
    const by_elin = await ask(elin, 'create_invite', { ...toList(house), email: 'ida@example.org' })
    const by_nils = await ask(nils, 'create_invite', toList(house))
    const seenBy = async (someone: typeof elin) =>
      (await ask(someone, 'list_invites', { list_id })).invites.map(({ id }) => id).toSorted()

    expect(await seenBy(elin)).toEqual([by_elin.invite.id, by_nils.invite.id].toSorted())
    expect(await seenBy(nils)).toEqual([by_nils.invite.id])
    expect(await answerTo(nils, 'revoke_invite', { invite_id: by_elin.invite.id })).toBe('not_found')
    expect(await answerTo(elin, 'revoke_invite', { invite_id: by_nils.invite.id })).toBe('yes')
  })

  it('is limited for an app to what it may do', async () => {
    const house = openHouse()
    const { deps, answerTo, elin, sten } = house
    const app = makeApp(deps, elin, { rights: ['households:write'], lists: 'every', households: 'every' })
    const by_admin = makeApp(deps, sten, { rights: ['households:write'] })

    expect(await answerTo(app, 'create_invite', toHousehold(house))).toBe('yes')
    expect(await answerTo(app, 'create_invite', toList(house))).toBe('not_allowed')
    expect(await answerTo(by_admin, 'create_invite', { to: 'server' })).toBe('not_allowed')
    expect(await answerTo(by_admin, 'list_invites', {})).toBe('not_allowed')
  })

  it('has to say to what', async () => {
    const { answerTo, elin, household_id, list_id } = openHouse()

    expect(await answerTo(elin, 'create_invite', { to: 'household' })).toBe('bad_request')
    expect(await answerTo(elin, 'create_invite', { to: 'list', household_id })).toBe('bad_request')
    expect(await answerTo(elin, 'create_invite', { to: 'household', household_id, list_id })).toBe(
      'bad_request',
    )
    expect(await answerTo(elin, 'list_invites', { household_id, list_id })).toBe('bad_request')
  })
})

describe('an invitation', () => {
  it('has a link to this server, and says what it gives', async () => {
    const house = openHouse()
    const { ask, elin } = house
    const { url, token, invite: made, emailed } = await ask(elin, 'create_invite', toHousehold(house))

    expect(url).toBe(`https://grotti.example.org/join#${token}`)
    expect(emailed).toBe(false)
    expect(made).toMatchObject({ to: 'household', name: 'Ekbacken', made_by: { name: 'Elin Ek' } })
    expect(await ask(null, 'read_invite', { token })).toEqual({
      to: 'household',
      name: 'Ekbacken',
      made_by: { id: elin.id, name: 'Elin Ek' },
      item_count: null,
      expires_at: made.expires_at,
      is_in: false,
    })
    expect(JSON.stringify(house.db.select().from(invite).all())).not.toContain(token)
  })

  it('works for one person', async () => {
    const house = openHouse()
    const { ask, answerTo, elin, nils, sten, household_id, list_id, changesDuring } = house
    const { token } = await ask(elin, 'create_invite', toHousehold(house))
    const join = async () => {
      expect(await ask(sten, 'accept_invite', { token })).toEqual({
        to: 'household',
        household_id,
        list_id: null,
      })
    }

    expect(await changesDuring(join)).toEqual([
      { kind: 'household_added', object_id: household_id, account_id: sten.id },
      { kind: 'list_added', object_id: list_id, account_id: sten.id },
      { kind: 'household', object_id: household_id, account_id: null },
      { kind: 'list', object_id: list_id, account_id: null },
    ])
    expect(await answerTo(nils, 'accept_invite', { token })).toBe('not_found')
    expect(await answerTo(null, 'read_invite', { token })).toBe('not_found')
    expect((await ask(elin, 'list_invites', { household_id })).invites).toEqual([])
  })

  describe('to a household, for many,', () => {
    const forMany = async () => {
      const house = openHouse()
      const { token, invite: made } = await house.ask(house.elin, 'create_invite', {
        ...toHousehold(house),
        for_many: true,
      })

      return { ...house, token, made }
    }

    it('works for everyone who gets it, until it is stopped', async () => {
      const { ask, answerTo, elin, nils, sten, household_id, token, made } = await forMany()
      expect(made.for_many).toBe(true)
      for (const someone of [nils, sten]) {
        expect(await answerTo(someone, 'accept_invite', { token })).toBe('yes')
      }
      expect((await ask(elin, 'list_invites', { household_id })).invites).toMatchObject([
        { id: made.id, for_many: true },
      ])

      await ask(elin, 'revoke_invite', { invite_id: made.id })
      expect(await answerTo(null, 'read_invite', { token })).toBe('not_found')
    })

    it.each([
      ['is removed', 'remove_member'],
      ['leaves', 'leave_household'],
    ] as const)('stops when someone %s, and leaves other invitations alone', async (_, how) => {
      const house = await forMany()
      const { ask, answerTo, elin, maja, household_id, token } = house
      const for_one = await ask(elin, 'create_invite', toHousehold(house))
      if (how === 'remove_member') await ask(elin, how, { household_id, account_id: maja.id })
      else await ask(maja, how, { household_id })

      expect(await answerTo(maja, 'accept_invite', { token })).toBe('not_found')
      expect(await answerTo(null, 'read_invite', { token: for_one.token })).toBe('yes')
    })

    it('tells those who are signed in whether they are in already', async () => {
      const { ask, nils, maja, token } = await forMany()
      expect((await ask(maja, 'read_invite', { token })).is_in).toBe(true)
      expect((await ask(nils, 'read_invite', { token })).is_in).toBe(false)
      await ask(nils, 'accept_invite', { token })
      expect((await ask(nils, 'read_invite', { token })).is_in).toBe(true)
    })

    it('stops when a guest on a list of the household is taken off, paused or removed', async () => {
      for (const how of ['remove_guest', 'pause_user', 'remove_user'] as const) {
        const { ask, answerTo, elin, sten, nils, list_id, token } = await forMany()
        const { id: account_id } = nils
        if (how === 'remove_guest') await ask(elin, how, { list_id, account_id })
        else await ask(sten, how, { account_id })
        expect(await answerTo(null, 'read_invite', { token })).toBe('not_found')
      }
    })

    it('stops when an admin pauses or removes someone in the household', async () => {
      for (const how of ['pause_user', 'remove_user'] as const) {
        const { ask, answerTo, sten, maja, token } = await forMany()
        await ask(sten, how, { account_id: maja.id })
        expect(await answerTo(null, 'read_invite', { token })).toBe('not_found')
      }
    })

    it('is not made for a list, for the server or by email', async () => {
      const house = openHouse()
      const { answerTo, elin, sten } = house
      const for_many = true
      const email = 'olle@example.org'

      expect(await answerTo(elin, 'create_invite', { ...toList(house), for_many })).toBe('bad_request')
      expect(await answerTo(sten, 'create_invite', { to: 'server', for_many })).toBe('bad_request')
      expect(await answerTo(elin, 'create_invite', { ...toHousehold(house), for_many, email })).toBe(
        'bad_request',
      )
    })
  })

  it('to a list gives only that list', async () => {
    const house = openHouse()
    const { ask, answerTo, nils, sten, household_id, list_id, changesDuring } = house
    const { token } = await ask(nils, 'create_invite', toList(house))
    expect(await ask(null, 'read_invite', { token })).toMatchObject({
      name: 'Veckohandling',
      item_count: 0,
      made_by: { name: 'Nils Berg' },
    })

    expect(await changesDuring(() => ask(sten, 'accept_invite', { token }))).toEqual([
      { kind: 'list_added', object_id: list_id, account_id: sten.id },
      { kind: 'list', object_id: list_id, account_id: null },
    ])
    expect(await answerTo(sten, 'get_household', { household_id })).toBe('not_found')
    expect(house.db.select().from(listGuest).where(eq(listGuest.account_id, sten.id)).all()).toHaveLength(1)
  })

  it('is not used up by someone who is in already', async () => {
    const house = openHouse()
    const { db, ask, answerTo, elin, maja, sten } = house
    const household = await ask(elin, 'create_invite', toHousehold(house))
    const to_list = await ask(elin, 'create_invite', toList(house))
    const server = await ask(sten, 'create_invite', { to: 'server' })
    for (const { token } of [household, to_list, server]) {
      expect(await answerTo(maja, 'accept_invite', { token })).toBe('yes')
      expect(await answerTo(null, 'read_invite', { token })).toBe('yes')
    }

    expect(db.select().from(listGuest).where(eq(listGuest.account_id, maja.id)).all()).toEqual([])
    expect(db.select().from(member).where(eq(member.account_id, maja.id)).all()).toHaveLength(1)
  })

  it('stops working after a week', async () => {
    const held = { now: new Date('2026-12-27T12:00:00Z') }
    const house = openHouse({ now: () => held.now })
    const { ask, answerTo, elin } = house
    const { token } = await ask(elin, 'create_invite', toHousehold(house))
    held.now = new Date('2027-01-03T11:59:00Z')
    expect(await answerTo(null, 'read_invite', { token })).toBe('yes')
    held.now = new Date('2027-01-03T12:01:00Z')
    expect(await answerTo(null, 'read_invite', { token })).toBe('not_found')
  })

  it('stops working when the one who made it could not make it any more', async () => {
    const stops = async (
      make: (house: House) => Promise<{ token: string }>,
      change: (house: House) => unknown,
    ) => {
      const house = openHouse()
      const { token } = await make(house)
      expect(await house.answerTo(null, 'read_invite', { token })).toBe('yes')
      change(house)

      return house.answerTo(null, 'read_invite', { token })
    }
    const byElin = (house: House) => house.ask(house.elin, 'create_invite', toHousehold(house))
    const byMaja = (house: House) => house.ask(house.maja, 'create_invite', toList(house))
    const bySten = (house: House) => house.ask(house.sten, 'create_invite', { to: 'server' })

    expect(await stops(byElin, ({ db }) => db.update(member).set({ role: 'member' }).run())).toBe('not_found')
    expect(await stops(byMaja, ({ db }) => db.delete(member).run())).toBe('not_found')
    expect(
      await stops(byMaja, ({ db }) => db.update(list).set({ deleted_at: '2026-12-27T12:00:00Z' }).run()),
    ).toBe('not_found')
    expect(await stops(bySten, ({ db }) => db.update(account).set({ role: 'user' }).run())).toBe('not_found')
    expect(
      await stops(bySten, ({ db }) => db.update(account).set({ paused_at: '2026-12-27T12:00:00Z' }).run()),
    ).toBe('not_found')
  })

  it('is not made for a server that takes no new people', async () => {
    const { deps, answerTo, sten } = openHouse()
    saveSettings(deps.db, { who_can_join: 'nobody' })

    expect(await answerTo(sten, 'create_invite', { to: 'server' })).toBe('conflict')
  })
})

describe('an invitation by email', () => {
  const posting = (deliver: () => Promise<void> = () => Promise.resolve()) => {
    const sent: { server: MailServer; mail: Mail }[] = []
    const house = openHouse({
      send_mail: async (server, mail) => {
        await deliver()
        sent.push({ server, mail })
      },
    })
    saveSettings(house.deps.db, {
      email_on: true,
      email_server: 'mail.example.org',
      email_user: 'grotti',
      email_sender: 'grotti@example.org',
    })
    saveSecret(house.deps, 'email_password', 'a password')

    return { ...house, house, sent }
  }

  it('is sent in the language of the one who invites, unless another is chosen', async () => {
    const { ask, elin, house, sent } = posting()
    const email = 'olle@example.org'
    const { emailed, url, invite: made } = await ask(elin, 'create_invite', { ...toHousehold(house), email })
    await ask(elin, 'create_invite', { ...toList(house), email, lang: 'en' })

    expect([emailed, made.email]).toEqual([true, email])
    expect(sent[0]).toMatchObject({
      server: { host: 'mail.example.org', port: 587, user: 'grotti', password: 'a password' },
      mail: { to: email, subject: 'Elin Ek vill ha med dig i hushållet Ekbacken' },
    })
    expect(sent[0]?.mail.text).toContain(url)
    expect(sent[1]?.mail.subject).toBe('Elin Ek wants to share the list Veckohandling with you')
  })

  it('can still be shared when the email cannot be sent', async () => {
    const { ask, elin, house } = posting(() => Promise.reject(new Error('No such mailbox')))
    const { emailed, token } = await ask(elin, 'create_invite', {
      ...toHousehold(house),
      email: 'olle@example.org',
    })

    expect(emailed).toBe(false)
    expect((await ask(null, 'read_invite', { token })).name).toBe('Ekbacken')
  })

  it('is not sent for someone who may not invite, or sends too many', async () => {
    const { answerTo, elin, maja, house, sent } = posting()
    const input = { ...toHousehold(house), email: 'olle@example.org' }
    expect(await answerTo(maja, 'create_invite', input)).toBe('not_allowed')
    expect(sent).toEqual([])

    for (const _ of Array.from({ length: 30 })) {
      expect(await answerTo(elin, 'create_invite', input)).toBe('yes')
    }
    expect(await answerTo(elin, 'create_invite', input)).toBe('too_many')
    expect(await answerTo(elin, 'create_invite', toHousehold(house))).toBe('yes')
    expect(sent).toHaveLength(30)
  })
})

it('is accepted by the person, not by an app', async () => {
  const house = openHouse()
  const { deps, ask, answerTo, elin } = house
  const { token } = await ask(elin, 'create_invite', toHousehold(house))
  const app = makeApp(deps, makePerson(deps, 'Olle Ek'), { rights: ['households:write'] })

  expect(await answerTo(app, 'accept_invite', { token })).toBe('not_allowed')
})
