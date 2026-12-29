import { asc, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { House } from '../testing/house.ts'

import { icaConnection, icaLink, notice } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { openHouse, whoMay } from '../testing/house.ts'
import { makeIca } from '../testing/ica.ts'
import { makeApp } from '../testing/people.ts'
import { askerFor } from './ica-accounts.ts'
import { createIcaRounds } from './ica-rounds.ts'
import { listsAtIca } from './ica.ts'
import { createRenewals } from './renewals.ts'
import { saveSettings } from './settings.ts'

const MINUTE = 60_000

const openServer = () => {
  const clock = { at: Date.parse('2026-12-28T08:00:00.000Z') }
  const now = () => new Date(clock.at)
  const ica = makeIca(now)
  const house = openHouse({ now, ask_outside: ica.ask_outside })
  const { deps, db, elin, list_id, ask } = house
  saveSettings(db, { ica_on: true })
  const failures: unknown[] = []
  const rounds = createIcaRounds(deps, (failure) => failures.push(failure))
  const person = { personal_number: ica.person.number, password: ica.person.password }

  const wait = async (milliseconds: number) => {
    const until = clock.at + milliseconds
    const step = milliseconds > MINUTE ? 5000 : 1000
    while (clock.at < until) {
      clock.at = Math.min(until, clock.at + step)
      await rounds.tick()
    }
  }
  const signIn = () => ask(elin, 'connect_ica', person)
  const link = async (name = 'Hemma') => {
    const there = ica.add(name)
    await signIn()
    await ask(elin, 'link_ica_list', { list_id, ica_list_id: there.offlineId })

    return there
  }
  const names = async () =>
    (await ask(elin, 'get_list', { list_id })).items.map(({ name }) => name).toSorted()
  const state = async () => (await ask(elin, 'get_ica_status', {})).links[0]?.state

  return { ...house, ica, clock, person, failures, rounds, wait, signIn, link, names, state }
}

const nameOf = (row: Record<string, unknown>) => String(row['productName'])

describe('signing in to ICA', () => {
  it('keeps the key sealed, and neither the personal number nor the password', async () => {
    const { db, ask, elin, ica, person, signIn } = openServer()
    const status = await signIn()
    const saved = JSON.stringify(db.select().from(icaConnection).all())
    const [refresh = ''] = ica.refresh.keys()

    expect(status).toEqual({ available: true, signed_in: true, links: [] })
    expect(await ask(elin, 'get_ica_status', {})).toEqual(status)
    for (const secret of [person.password, person.personal_number, refresh]) {
      expect(saved).not.toContain(secret)
    }
  })

  it('takes a personal number of ten digits, with a dash', async () => {
    const { ask, elin, person } = openServer()
    const personal_number = `${person.personal_number.slice(2, 8)}-${person.personal_number.slice(8)}`

    expect(await ask(elin, 'connect_ica', { ...person, personal_number })).toMatchObject({ signed_in: true })
  })

  it('asks ICA nothing about something that is not a personal number', async () => {
    const { answerTo, elin, person, ica } = openServer()

    expect(await answerTo(elin, 'connect_ica', { ...person, personal_number: '199001019803' })).toBe(
      'bad_request',
    )
    expect(ica.seen).toEqual([])
  })

  it('tries a wrong password once, says so, and stops after a few times', async () => {
    const { answerTo, elin, person, ica } = openServer()
    const wrong = { ...person, password: 'fel' }
    const first = await answerTo(elin, 'connect_ica', wrong)
    const tried = ica.seen.filter(({ body }) => body.includes('password=')).length
    for (let times = 0; times < 4; times += 1) await answerTo(elin, 'connect_ica', wrong)

    expect(first).toBe('not_allowed')
    expect(tried).toBe(1)
    expect(await answerTo(elin, 'connect_ica', person)).toBe('too_many')
  })

  it('counts only the sign-ins that went wrong, and a right one does not make up for them', async () => {
    const { answerTo, ask, elin, person } = openServer()
    const wrong = { ...person, password: 'fel' }
    for (let times = 0; times < 4; times += 1) await answerTo(elin, 'connect_ica', wrong)
    for (let times = 0; times < 6; times += 1) await ask(elin, 'connect_ica', person)

    expect(await answerTo(elin, 'connect_ica', wrong)).toBe('not_allowed')
    expect(await answerTo(elin, 'connect_ica', person)).toBe('too_many')
  })

  it('does not let more through when they are all sent at once', async () => {
    const { answerTo, elin, person } = openServer()
    const wrong = { ...person, password: 'fel' }
    const answers = await Promise.all(Array.from({ length: 8 }, () => answerTo(elin, 'connect_ica', wrong)))

    expect(answers.filter((answer) => answer === 'too_many')).toHaveLength(3)
  })

  it('does not say why in a way that gives away the personal number', async () => {
    const { ask, elin, person } = openServer()
    const failure: unknown = await ask(elin, 'connect_ica', { ...person, password: 'fel' }).catch(
      (problem: unknown) => problem,
    )

    expect(String(failure)).not.toContain(person.personal_number)
    expect(JSON.stringify(failure)).not.toContain(person.personal_number)
  })

  it('passes on what went wrong, but nothing of what ICA answered', async () => {
    const broken = Object.assign(new Error('Parse Error: Invalid header'), {
      code: 'HPE_INVALID_HEADER_TOKEN',
      rawPacket: Buffer.from('{"access_token":"_0XBsecret"}'),
    })
    const { db, ask, elin } = openHouse({ ask_outside: () => Promise.reject(broken) })
    saveSettings(db, { ica_on: true })
    const failure: unknown = await ask(elin, 'connect_ica', {
      personal_number: '199001019802',
      password: 'hemligt',
    }).catch((problem: unknown) => problem)
    const cause = failure instanceof Error ? failure.cause : undefined

    expect(refusalIn(failure)?.error).toBe('other_server_failed')
    expect(cause).toMatchObject({ message: broken.message, code: broken.code })
    expect(cause).not.toHaveProperty('rawPacket')
  })

  it('says that ICA failed when it sends the sign-in on to something that is no address', async () => {
    const { person, ica } = openServer()
    const lost = openHouse({
      ask_outside: async (url, asking) => {
        const answer = await ica.ask_outside(url, asking)

        return answer.location === undefined ? answer : { ...answer, location: 'https://[_0XBsecret' }
      },
    })
    saveSettings(lost.db, { ica_on: true })

    expect(await lost.answerTo(lost.elin, 'connect_ica', person)).toBe('other_server_failed')
  })

  it('says that ICA failed when the server is not in Sweden or ICA does not answer', async () => {
    const { ask, elin, person, ica, answerTo, signIn } = openServer()
    await signIn()
    ica.held.is_in_sweden = false

    await expect(ask(elin, 'list_ica_lists', {})).rejects.toThrow('ICA only answers servers in Sweden')
    ica.held.is_down = true
    expect(await answerTo(elin, 'connect_ica', person)).toBe('other_server_failed')
  })

  it('is only there when the superadmin has turned it on', async () => {
    const { db, ask, answerTo, elin, person, ica } = openServer()
    saveSettings(db, { ica_on: false })

    expect(await ask(elin, 'get_ica_status', {})).toMatchObject({ available: false })
    expect(await answerTo(elin, 'connect_ica', person)).toBe('conflict')
    expect(await answerTo(elin, 'list_ica_lists', {})).toBe('conflict')
    expect(ica.seen).toEqual([])
  })

  it('is never for other apps', async () => {
    const { deps, answerTo, elin, person, list_id } = openServer()
    const app = makeApp(deps, elin, { rights: ['lists:read', 'lists:write'], lists: 'every' })

    expect(await answerTo(app, 'connect_ica', person)).toBe('not_allowed')
    expect(await answerTo(app, 'list_ica_lists', {})).toBe('not_allowed')
    expect(await answerTo(app, 'link_ica_list', { list_id, new_name: 'Hemma' })).toBe('not_allowed')
    expect(await answerTo(app, 'get_ica_status', {})).toBe('yes')
  })
})

describe('the lists at ICA', () => {
  it('shows names and how many things are left, but not to somebody who has not signed in', async () => {
    const { ask, answerTo, elin, maja, ica, signIn } = openServer()
    ica.add('Hemma', [{ productName: 'Mjölk' }, { productName: 'Ost', isStrikedOver: true }])
    await signIn()

    expect((await ask(elin, 'list_ica_lists', {})).lists).toMatchObject([{ name: 'Hemma', item_count: 1 }])
    expect(await answerTo(maja, 'list_ica_lists', {})).toBe('conflict')
  })

  it('makes a new list when asked for one', async () => {
    const { ask, elin, list_id, ica, signIn } = openServer()
    await signIn()
    const link = await ask(elin, 'link_ica_list', { list_id, new_name: 'Från Grotti' })

    expect(link).toMatchObject({ ica_name: 'Från Grotti', state: 'waiting', through: { id: elin.id } })
    expect(ica.lists.map(({ title }) => title)).toEqual(['Från Grotti'])
  })

  it('links to one that exists, once', async () => {
    const { answerTo, elin, list_id, link } = openServer()
    await link()

    expect(await answerTo(elin, 'link_ica_list', { list_id, new_name: 'En till' })).toBe('conflict')
  })

  it.each([
    [{ ica_list_id: 'nowhere' }, 'not_found'],
    [{}, 'bad_request'],
    [{ ica_list_id: 'one', new_name: 'Other' }, 'bad_request'],
  ])('says no to %j', async (to, answer) => {
    const { answerTo, elin, list_id, signIn } = openServer()
    await signIn()

    expect(await answerTo(elin, 'link_ica_list', { list_id, ...to })).toBe(answer)
  })
})

describe('keeping in step', () => {
  it('sends a few seconds after a change, and fetches every five minutes', async () => {
    const { ask, elin, list_id, link, names, state, wait, ica } = openServer()
    const there = await link()
    await wait(5000)
    const asked = ica.seen.length
    await wait(MINUTE)
    const idle = ica.seen.length - asked
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk', amount: 2, unit: 'l' }] })
    await wait(2000)
    const early = there.rows.length
    await wait(2000)

    expect(idle).toBe(0)
    expect(early).toBe(0)
    expect(there.rows).toMatchObject([{ productName: 'Mjölk', quantity: 2, unit: 'l' }])
    expect(await state()).toBe('in_step')
    there.rows.push({ offlineId: 'APP-1', productName: 'Smör', isStrikedOver: false })
    await wait(6 * MINUTE)
    expect(await names()).toEqual(['Mjölk', 'Smör'])
  })

  it('fetches twice a minute while somebody has the list open', async () => {
    const { deps, elin, list_id, link, names, wait } = openServer()
    const there = await link()
    await wait(5000)
    deps.live.join({ id: null, account_id: elin.id, list_id, look: () => undefined, end: () => undefined })
    there.rows.push({ offlineId: 'APP-1', productName: 'Smör', isStrikedOver: false })
    await wait(31_000)

    expect(await names()).toEqual(['Smör'])
  })

  it('changes only what changed in a row, and keeps what ICA has written about it', async () => {
    const { ask, elin, list_id, link, wait } = openServer()
    const there = await link()
    there.rows.push({
      offlineId: 'app-1',
      productName: 'Mjölk',
      articleGroupId: 10,
      isSmartItem: true,
      isStrikedOver: false,
    })
    await wait(5000)
    const [item] = (await ask(elin, 'get_list', { list_id })).items
    await ask(elin, 'tick_item', { list_id, item_id: item?.id ?? '' })
    await wait(5000)

    expect(there.rows).toMatchObject([
      {
        offlineId: 'app-1',
        productName: 'Mjölk',
        articleGroupId: 10,
        isSmartItem: true,
        isStrikedOver: true,
      },
    ])
  })

  it('syncs at once when asked, also through another app', async () => {
    const { deps, ask, elin, list_id, link, wait } = openServer()
    const there = await link()
    await wait(5000)
    const app = makeApp(deps, elin, { rights: ['lists:read', 'lists:write'], lists: [list_id] })
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })

    expect(await ask(app, 'sync_ica_now', { list_id })).toMatchObject({ state: 'in_step' })
    expect(there.rows.map(nameOf)).toEqual(['Mjölk'])
  })

  it('renews the key with the one it got last, and only once for two lists at the same time', async () => {
    const { deps, ask, elin, ica, link, wait, state } = openServer()
    const { list } = await ask(elin, 'create_list', { name: 'Stugan', household_id: null })
    await link()
    await ask(elin, 'link_ica_list', { list_id: list.id, new_name: 'Stugan' })
    await wait(5000)
    const renewals = () => ica.seen.filter(({ body }) => body.includes('grant_type=refresh_token')).length
    const before = renewals()
    await wait(60 * MINUTE)

    expect(before).toBe(0)
    expect(renewals()).toBeGreaterThan(7)
    expect(renewals()).toBeLessThan(13)
    expect(await state()).toBe('in_step')
    expect(
      deps.db
        .select()
        .from(icaLink)
        .all()
        .map((one) => one.state),
    ).toEqual(['in_step', 'in_step'])
  })

  it('tries more and more seldom while ICA does not answer, and carries on when it does', async () => {
    const { ask, elin, list_id, link, wait, ica, state, failures } = openServer()
    const there = await link()
    await wait(5000)
    ica.held.is_down = true
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const before = ica.seen.length
    await wait(60 * MINUTE)
    const tries = ica.seen.length - before
    const meanwhile = await state()
    ica.held.is_down = false
    await wait(60 * MINUTE)

    expect(tries).toBeGreaterThan(4)
    expect(tries).toBeLessThan(10)
    expect(failures).toHaveLength(tries)
    expect(meanwhile).toBe('waiting')
    expect(there.rows.map(nameOf)).toEqual(['Mjölk'])
  })

  it.each([
    ['sent and fetched now', 'sync_ica_now'],
    ['signed in again', 'connect_ica'],
  ] as const)('no longer rests when somebody has %s after ICA was down', async (_, how) => {
    const { ask, elin, list_id, link, person, wait, ica } = openServer()
    const there = await link()
    await wait(5000)
    ica.held.is_down = true
    await wait(130 * MINUTE)
    ica.held.is_down = false
    if (how === 'sync_ica_now') await ask(elin, how, { list_id })
    else await ask(elin, how, person)
    await wait(20_000)
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await wait(5000)

    expect(there.rows.map(nameOf)).toEqual(['Mjölk'])
  })

  it.each([
    ['the rows are left out', 'rows', 3],
    ['the rows are left out', 'rows', 7],
    ['the names are called something else', 'productName', 3],
    ['the names are called something else', 'productName', 7],
    ['the ticks are called something else', 'isStrikedOver', 3],
    ['the amounts are called something else', 'quantity', 7],
  ] as const)('leaves the list here as it is when %s (%s, %i things)', async (_, field, count) => {
    const { ask, elin, list_id, link, wait, ica, state, failures } = openServer()
    const items = Array.from({ length: count }, (__, at) => ({
      name: `Sak ${'abcdefg'.charAt(at)}`,
      amount: 2,
    }))
    await ask(elin, 'add_items', { list_id, items })
    await link()
    await wait(5000)
    const on = async () =>
      (await ask(elin, 'get_list', { list_id })).items.map(({ name, to_buy, ticks }) => ({
        name,
        to_buy,
        ticks,
      }))
    const before = await on()
    ica.held.leaves_out = field
    const sent = ica.seen.filter(({ method }) => method === 'POST').length
    await wait(11 * MINUTE)

    expect(await on()).toEqual(before)
    expect(await state()).toBe('waiting')
    expect(failures).not.toHaveLength(0)
    expect(ica.seen.filter(({ method }) => method === 'POST')).toHaveLength(sent)
    ica.held.leaves_out = null
    await wait(10 * MINUTE)
    expect(await state()).toBe('in_step')
    expect(await on()).toEqual(before)
  })

  it('leaves a thing as it is when only its own row cannot be read', async () => {
    const { ask, elin, list_id, link, names, wait } = openServer()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Bröd' }] })
    const there = await link()
    await wait(5000)
    there.rows = there.rows.map((row) =>
      row['productName'] === 'Mjölk' ? { ...row, productName: ' ' } : row,
    )
    await wait(11 * MINUTE)

    expect(await names()).toEqual(['Bröd', 'Mjölk'])
  })

  it('stops sending a name that starts with a number once ICA has it', async () => {
    const { ask, elin, list_id, link, names, wait, ica, state } = openServer()
    const all = ['7 up', '2 dl grädde', '3 minuters havregryn', '2 Mjölk', '2 l']
    await ask(elin, 'add_items', { list_id, items: all.slice(0, 2).map((name) => ({ name })) })
    const there = await link()
    await wait(5000)
    await ask(elin, 'add_items', { list_id, items: all.slice(2).map((name) => ({ name })) })
    await wait(5000)
    const sent = ica.seen.length
    await wait(4 * MINUTE)

    expect(ica.seen).toHaveLength(sent)
    expect(await state()).toBe('in_step')
    expect(await names()).toEqual(all.toSorted())
    expect(there.rows.map(nameOf).toSorted()).toEqual(all.toSorted())
  })

  it('asks seldom about a row that ICA never takes, and tries again when the thing changes', async () => {
    const { ask, elin, list_id, link, wait, ica, state } = openServer()
    const there = await link()
    ica.held.refuses = 'Mjölk'
    await wait(5000)
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Bröd' }] })
    await wait(30 * MINUTE)
    const sends = ica.seen.filter(({ url }) => url.endsWith('/sync')).length
    const waiting = await state()
    await wait(30 * MINUTE)

    expect(sends).toBeLessThan(10)
    expect(waiting).toBe('waiting')
    expect(ica.seen.filter(({ url }) => url.endsWith('/sync'))).toHaveLength(sends)
    ica.held.refuses = null
    const [item] = (await ask(elin, 'get_list', { list_id })).items.filter(({ name }) => name === 'Mjölk')
    await ask(elin, 'set_item_amount', { list_id, item_id: item?.id ?? '', amount: 2, unit: 'l' })
    await wait(5000)
    expect(there.rows.map(nameOf).toSorted()).toEqual(['Bröd', 'Mjölk'])
    expect(await state()).toBe('in_step')
  })

  it('makes a new row when the answer was lost and the row was removed at ICA meanwhile', async () => {
    const { ask, elin, list_id, link, wait, ica, state } = openServer()
    const there = await link()
    await wait(5000)
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    ica.held.loses_answer = () => {
      const [row] = there.rows
      ica.remove(there, String(row?.['offlineId']))
    }
    await wait(5 * MINUTE)

    expect(there.rows.map(nameOf)).toEqual(['Mjölk'])
    expect(await state()).toBe('in_step')
  })

  it('does not say that it is in step while the person whose account it uses is paused', async () => {
    const { db, ask, sten, elin, link, wait } = openServer()
    await link()
    await wait(5000)
    const state = () => db.select().from(icaLink).get()?.state
    const before = state()
    await ask(sten, 'pause_user', { account_id: elin.id })
    await wait(10 * MINUTE)
    const meanwhile = state()
    await ask(sten, 'resume_user', { account_id: elin.id })
    await wait(10 * MINUTE)

    expect([before, meanwhile, state()]).toEqual(['in_step', 'waiting', 'in_step'])
  })

  it('lets go of a link that waits for a sign-in when that person no longer sees the list', async () => {
    const { db, ask, elin, maja, household_id, list_id, person, wait, ica } = openServer()
    const there = ica.add('Hemma')
    await ask(maja, 'connect_ica', person)
    await ask(maja, 'link_ica_list', { list_id, ica_list_id: there.offlineId })
    await wait(5000)
    ica.refresh.clear()
    await wait(60 * MINUTE)
    const before = db.select().from(icaLink).get()?.state
    await ask(elin, 'remove_member', { household_id, account_id: maja.id })
    await wait(5000)

    expect(before).toBe('sign_in_again')
    expect(db.select().from(icaLink).all()).toEqual([])
  })

  it.each([
    ['ICA does not answer', false],
    ['that person is paused', true],
  ])('lets go of a link when that person no longer sees the list, also while %s', async (_, is_paused) => {
    const { db, ask, sten, elin, maja, household_id, list_id, person, wait, ica } = openServer()
    const there = ica.add('Hemma')
    await ask(maja, 'connect_ica', person)
    await ask(maja, 'link_ica_list', { list_id, ica_list_id: there.offlineId })
    await wait(5000)
    if (is_paused) await ask(sten, 'pause_user', { account_id: maja.id })
    else ica.held.is_down = true
    await wait(10 * MINUTE)
    const before = db.select().from(icaLink).all().length
    await ask(elin, 'remove_member', { household_id, account_id: maja.id })
    await wait(60 * MINUTE)

    expect(before).toBe(1)
    expect(db.select().from(icaLink).all()).toEqual([])
  })

  it('tells the person once when ICA wants them to sign in again, and leaves ICA alone until then', async () => {
    const { db, ask, elin, maja, ica, link, wait, state, signIn, list_id } = openServer()
    const there = await link()
    await wait(5000)
    ica.refresh.clear()
    await wait(60 * MINUTE)
    const asked = ica.seen.length
    await wait(60 * MINUTE)
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })

    expect(ica.seen).toHaveLength(asked)
    expect(await state()).toBe('sign_in_again')
    expect((await ask(elin, 'list_notices', {})).notices).toMatchObject([
      { kind: 'app_stopped', name: 'ICA' },
    ])
    expect((await ask(maja, 'list_notices', {})).notices).toEqual([])
    expect(db.select().from(notice).all()).toHaveLength(1)

    await signIn()
    await wait(5000)
    expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
    expect(await state()).toBe('in_step')
    expect(there.rows.map(nameOf)).toEqual(['Mjölk'])
  })

  it('lets go of the link, and keeps everything here, an hour after the list at ICA was removed', async () => {
    const { ask, elin, list_id, link, names, wait, ica, state } = openServer()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }, { name: 'Bröd' }] })
    await link()
    await wait(5000)
    ica.lists.length = 0
    await wait(30 * MINUTE)
    const meanwhile = await state()
    await wait(45 * MINUTE)

    expect(meanwhile).toBe('waiting')
    expect(await state()).toBeUndefined()
    expect(await names()).toEqual(['Bröd', 'Mjölk'])
    expect((await ask(elin, 'list_notices', {})).notices).toMatchObject([
      { kind: 'app_stopped', name: 'Hemma', list_id },
    ])
  })

  it('carries on when the list at ICA was only gone for a while', async () => {
    const { ask, elin, list_id, link, names, wait, ica, state } = openServer()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const there = await link()
    await wait(5000)
    ica.lists.length = 0
    await wait(30 * MINUTE)
    ica.lists.push(there)
    await wait(45 * MINUTE)

    expect(await state()).toBe('in_step')
    expect(await names()).toEqual(['Mjölk'])
  })

  it('rests while it is turned off for the server, and does not say that it is in step', async () => {
    const { ask, sten, ica, link, wait, state } = openServer()
    await link()
    await wait(5000)
    const before = await state()
    await ask(sten, 'update_server_settings', { ica_on: false })
    const asked = ica.seen.length
    await wait(30 * MINUTE)

    expect(ica.seen).toHaveLength(asked)
    expect([before, await state()]).toEqual(['in_step', 'waiting'])

    await ask(sten, 'update_server_settings', { ica_on: true })
    await wait(MINUTE)
    expect(await state()).toBe('in_step')
  })

  it('tells everyone who follows the list how the link is doing, and only when that changes', async () => {
    const { ask, elin, maja, list_id, link, wait, ica, signIn } = openServer()
    await link()
    const following = { seen: (await ask(maja, 'get_list', { list_id })).seen }
    const news = async () => {
      const { changes, seen } = await ask(maja, 'get_changes', { after: following.seen })
      following.seen = seen

      return changes.map(({ list }) => [list?.ica_name, list?.ica_state, list?.ica_through?.id])
    }

    await wait(5000)
    expect(await news()).toEqual([['Hemma', 'in_step', elin.id]])
    await wait(30 * MINUTE)
    expect(await news()).toEqual([])
    ica.refresh.clear()
    await wait(30 * MINUTE)
    expect(await news()).toEqual([['Hemma', 'sign_in_again', elin.id]])
    await signIn()
    expect(await news()).toEqual([['Hemma', 'waiting', elin.id]])
  })

  it('shows at once in an open list that it is in step, and that ICA wants them to sign in again', async () => {
    const { deps, maja, list_id, link, wait, ica, state } = openServer()
    const states: Promise<unknown>[] = []
    deps.live.join({
      id: null,
      account_id: maja.id,
      list_id,
      look: () => states.push(state()),
      end: () => undefined,
    })
    const shown = async () => {
      await new Promise(setImmediate)

      return (await Promise.all(states)).at(-1)
    }
    await link()
    await wait(5000)
    const first = await shown()
    ica.refresh.clear()
    ica.access.clear()
    await wait(MINUTE)

    expect([first, await shown()]).toEqual(['in_step', 'sign_in_again'])
  })

  it('has saved a key that is being renewed once the server may stop', async () => {
    const { deps, db, elin, link, wait, clock, ica, rounds } = openServer()
    await link()
    await wait(5000)
    const saved = () => db.select().from(icaConnection).get()?.refresh_secret
    const [before, spent] = [saved(), [...ica.refresh.keys()]]
    clock.at += 20 * MINUTE
    void rounds.tick()
    const meanwhile = saved()
    await deps.renewals.stop()

    expect(meanwhile).toBe(before)
    expect([...ica.refresh.keys()]).not.toEqual(spent)
    expect(saved()).not.toBe(before)
    const later = { ...deps, renewals: createRenewals() }
    expect((await listsAtIca(askerFor(later, elin.id))).map(({ name }) => name)).toEqual(['Hemma'])
  })
})

describe('signing out of ICA', () => {
  it('stops the links, forgets the key and leaves both lists as they are', async () => {
    const { db, ask, elin, list_id, link, wait, names, ica } = openServer()
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const there = await link()
    await wait(5000)
    await ask(elin, 'disconnect_ica', {})
    const asked = ica.seen.length
    await ask(elin, 'add_items', { list_id, items: [{ name: 'Bröd' }] })
    await wait(10 * MINUTE)

    expect(await ask(elin, 'get_ica_status', {})).toMatchObject({ signed_in: false, links: [] })
    expect(db.select().from(icaConnection).all()).toEqual([])
    expect(await names()).toEqual(['Bröd', 'Mjölk'])
    expect(there.rows.map(nameOf)).toEqual(['Mjölk'])
    expect(ica.seen).toHaveLength(asked)
  })

  it('leaves what is told about a list, also one that is called ICA', async () => {
    const { ask, elin, ica, link, wait } = openServer()
    await link('ICA')
    await wait(5000)
    ica.lists.length = 0
    await wait(75 * MINUTE)
    await ask(elin, 'disconnect_ica', {})

    expect((await ask(elin, 'list_notices', {})).notices).toMatchObject([
      { kind: 'app_stopped', name: 'ICA' },
    ])
  })

  it('goes on with the new key when the person signs in once more', async () => {
    const { ica, link, signIn, state, wait } = openServer()
    await link()
    const [old = ''] = ica.refresh.keys()
    await signIn()
    ica.refresh.delete(old)
    await wait(30 * MINUTE)

    expect(await state()).toBe('in_step')
  })
})

describe('removing somebody who has signed in to ICA', () => {
  it('forgets their key', async () => {
    const { db, ask, sten, elin, signIn } = openServer()
    await signIn()
    expect(db.select().from(icaConnection).all()).toHaveLength(1)
    await ask(sten, 'remove_user', { account_id: elin.id })

    expect(db.select().from(icaConnection).all()).toEqual([])
  })
})

describe('who may', () => {
  const linked = (house: House) => {
    const { db, deps, maja, list_id } = house
    saveSettings(db, { ica_on: true })
    db.insert(icaConnection)
      .values({ account_id: maja.id, state: 'connected', connected_at: deps.now().toISOString() })
      .run()
    db.insert(icaLink)
      .values({
        list_id,
        account_id: maja.id,
        ica_list_id: 'ICA-1',
        ica_name: 'Hemma',
        state: 'waiting',
        agreed: null,
      })
      .run()

    return { list_id }
  }

  it('stops a link: the one whose account it uses, and the one who made the list', async () => {
    expect(await whoMay('unlink_ica_list', linked)).toEqual({
      runs: 'yes',
      member: 'yes',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
  })

  it('links a list or syncs it: nobody who does not see it', async () => {
    const on = (house: House) => {
      saveSettings(house.db, { ica_on: true })

      return house.list_id
    }
    const link = await whoMay('link_ica_list', (house) => ({ list_id: on(house), new_name: 'Hemma' }))
    const sync = await whoMay('sync_ica_now', (house) => ({ list_id: on(house) }))

    expect(link).toEqual({
      runs: 'conflict',
      member: 'conflict',
      guest: 'conflict',
      stranger: 'not_found',
    })
    expect(sync.stranger).toBe('not_found')
  })

  it('shows links only on lists that somebody sees', async () => {
    const { ask, db, elin, sten, link } = openServer()
    await link()

    expect((await ask(elin, 'get_ica_status', {})).links).toHaveLength(1)
    expect((await ask(sten, 'get_ica_status', {})).links).toEqual([])
    expect(
      db.select().from(icaLink).where(eq(icaLink.account_id, elin.id)).orderBy(asc(icaLink.list_id)).all(),
    ).toHaveLength(1)
  })
})
