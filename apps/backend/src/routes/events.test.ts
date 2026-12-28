import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { buildApp } from '../app.ts'
import { readConfig } from '../config.ts'
import { openEvents } from '../testing/events.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp, makePerson } from '../testing/people.ts'

const closing: (() => Promise<unknown>)[] = []

afterEach(async () => {
  vi.useRealTimers()
  for (const close of closing.splice(0)) await close()
})

const serving = async () => {
  const house = openHouse({ config: readConfig({ GROTTI_VERSION: '0.1.57' }) })
  const app = buildApp(house.deps)
  const address = await app.listen({ port: 0, host: '127.0.0.1' })
  closing.push(() => app.close())
  const send = async ({ token }: Someone, method: string, path: string, body?: unknown) => {
    const answer = await fetch(`${address}${path}`, {
      method,
      headers: { cookie: `grotti_session=${token}`, 'content-type': 'application/json' },
      body: body === undefined ? null : JSON.stringify(body),
    })

    return answer.json()
  }
  const add = (who: Someone, name: string, more: object = {}) =>
    send(who, 'POST', `/api/lists/${house.list_id}/items`, { items: [{ name }], ...more })

  return { ...house, app, address, send, add }
}

const tickingHouse = (clock: { ahead: number }) => {
  const house = openHouse({ now: () => new Date(Date.now() + clock.ahead) })

  return { ...house, live: house.deps.live }
}

describe('live events', () => {
  it('show two people each other’s changes', async () => {
    const { address, add, elin, nils } = await serving()
    const [forElin, forNils] = [await openEvents(address, elin), await openEvents(address, nils)]
    expect(forElin.headers.get('content-type')).toContain('text/event-stream')
    expect(forElin.headers.get('cache-control')).toBe('no-store')
    expect(forElin.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(await forElin.next()).toEqual({ kind: 'hello', id: 0, data: { version: '0.1.57', seen: 0 } })

    await add(elin, 'Mjölk')
    expect((await forNils.nextOf('change')).item?.name).toBe('Mjölk')
    await add(nils, 'Bröd')
    expect((await forElin.nextOf('change')).item?.name).toBe('Mjölk')
    expect(await forElin.nextOf('change')).toMatchObject({
      by: { name: 'Nils Berg' },
      item: { name: 'Bröd' },
    })
  })

  it('give someone who was away exactly what they missed', async () => {
    const { address, add, elin, nils } = await serving()
    const before = await openEvents(address, nils)
    await add(elin, 'Mjölk')
    const { seq } = await before.nextOf('change')
    before.stop()
    await add(elin, 'Bröd')
    await add(elin, 'Ost')

    for (const how of [
      { headers: { 'last-event-id': `${seq}` }, query: '?after=0' },
      { query: `?after=${seq}` },
    ]) {
      const again = await openEvents(address, nils, how)
      expect((await again.nextOf('change')).item?.name).toBe('Bröd')
      expect((await again.nextOf('change')).item?.name).toBe('Ost')
      expect(again.left).toEqual([])
    }
  })

  it('send a change that comes twice once', async () => {
    const { address, add, elin, nils } = await serving()
    const events = await openEvents(address, nils)
    const change = { id: crypto.randomUUID(), made_at: new Date().toISOString(), seen: 0 }
    await add(elin, 'Mjölk', { change })
    await add(elin, 'Mjölk', { change })
    await add(elin, 'Bröd')

    expect((await events.nextOf('change')).item).toMatchObject({ name: 'Mjölk', parts: [{}] })
    expect((await events.nextOf('change')).item?.name).toBe('Bröd')
  })

  it('stop for a list when someone loses it, and go on with the others', async () => {
    const { address, add, ask, send, elin, nils, list_id } = await serving()
    const { list } = await ask(nils, 'create_list', { name: 'Min egen', household_id: null })
    const events = await openEvents(address, nils, { query: `?open=${list_id}` })
    await send(elin, 'DELETE', `/api/lists/${list_id}/guests/${nils.id}`)
    await add(elin, 'Hemligt')
    await send(nils, 'POST', `/api/lists/${list.id}/items`, { items: [{ name: 'Te' }] })

    expect(await events.nextOf('change')).toMatchObject({ kind: 'list_gone', id: list_id })
    expect((await events.nextOf('change')).item?.name).toBe('Te')
    expect(events.left).toEqual([])
  })

  it('tell when to start over', async () => {
    const { address, nils } = await serving()
    const events = await openEvents(address, nils, { query: '?after=99' })

    expect((await events.next()).kind).toBe('hello')
    expect(await events.next()).toEqual({ kind: 'start_over', id: 0, data: { seen: 0 } })
  })

  it('go on when there is more than fits in one answer', async () => {
    const { address, ask, elin, nils, list_id } = await serving()
    const items = Array.from({ length: 200 }, (_, at) => ({ name: `Sak ${at}` }))
    for (const part of [0, 1, 2]) {
      await ask(elin, 'add_items', {
        list_id,
        items: items.map(({ name }) => ({ name: `${name} i ${part}` })),
      })
    }
    const events = await openEvents(address, nils, { query: '?after=0' })
    const seen = new Set<string>()
    while (seen.size < 600) seen.add((await events.nextOf('change')).id)

    expect(events.left).toEqual([])
  }, 20_000)
})

describe('who is here', () => {
  it('is everyone with the list open in one of Grotti’s own apps, until they close it', async () => {
    const { address, deps, elin, maja, nils, sten, list_id } = await serving()
    const byApp = makeApp(deps, maja, { rights: ['lists:read'], lists: [list_id] })
    const query = `?open=${list_id}`
    const forElin = await openEvents(address, elin, { query })
    await openEvents(address, byApp, { query, by: 'app' })
    await openEvents(address, sten, { query })
    const namesHere = async () =>
      (await forElin.nextOf('here')).lists.map(({ here }) => here.map(({ name }) => name).toSorted())
    expect(await namesHere()).toEqual([['Elin Ek']])

    const forNils = await openEvents(address, nils, { query })
    expect(await namesHere()).toEqual([['Elin Ek', 'Nils Berg']])
    forNils.stop()
    expect(await namesHere()).toEqual([['Elin Ek']])
  })

  it('is not told to an app that may not read lists', async () => {
    const { address, add, deps, elin, nils, household_id, list_id } = await serving()
    const app = makeApp(deps, elin, {
      rights: ['lists:add', 'pantry:read'],
      lists: [list_id],
      households: [household_id],
    })
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    await openEvents(address, nils, { query: `?open=${list_id}` })
    const events = await openEvents(address, app, { by: 'app' })
    await add(elin, 'Mjölk')
    vi.advanceTimersByTime(5000)

    expect((await events.next()).kind).toBe('hello')
    expect((await events.next()).kind).toBe('seen')
  })

  it('stops saying that someone ticks two minutes after the last time', async () => {
    const clock = { ahead: 0 }
    const { deps, live, ask, elin, nils, list_id } = tickingHouse(clock)
    const ticking = async () => (await ask(elin, 'get_list', { list_id })).list.ticking?.name ?? null
    live.join({ id: null, account_id: nils.id, list_id, look: () => {}, end: () => {} })
    const { changes } = await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    await ask(nils, 'tick_item', { list_id, item_id: changes[0]?.id ?? '' })

    expect(await ticking()).toBe('Nils Berg')
    clock.ahead = 3 * 60_000
    expect(await ticking()).toBeNull()
    expect(deps.live).toBe(live)
  })

  it('says who is ticking things off', async () => {
    const { address, ask, send, elin, nils, list_id } = await serving()
    const { changes } = await ask(elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const forElin = await openEvents(address, elin)
    await openEvents(address, nils, { query: `?open=${list_id}` })
    expect((await forElin.nextOf('here')).lists).toMatchObject([{ list_id, ticking: null }])
    await send(nils, 'POST', `/api/lists/${list_id}/items/${changes[0]?.id}/tick`)

    expect((await forElin.nextOf('here')).lists).toMatchObject([{ ticking: { name: 'Nils Berg' } }])
  })

  it('says who is shopping, also when they do not have the list open', async () => {
    const { address, send, elin, nils, list_id } = await serving()
    const forElin = await openEvents(address, elin)
    await send(nils, 'POST', `/api/lists/${list_id}/start-shopping`)
    expect((await forElin.nextOf('here')).lists).toMatchObject([
      { list_id, here: [], ticking: null, shopping: [{ name: 'Nils Berg' }] },
    ])

    await send(nils, 'POST', `/api/lists/${list_id}/stop-shopping`)
    expect((await forElin.nextOf('here')).lists).toEqual([])
  })
})

describe('who may listen', () => {
  it('is whoever is signed in, and apps that may read', async () => {
    const { address, deps, elin, list_id } = await serving()
    const statusFor = async (...rights: Parameters<typeof makeApp>[2]['rights']) =>
      (await openEvents(address, makeApp(deps, elin, { rights, lists: [list_id] }), { by: 'app' })).status

    expect((await fetch(`${address}/api/events`)).status).toBe(401)
    expect(await statusFor('lists:add')).toBe(403)
    expect(await statusFor('lists:read')).toBe(200)
    expect(await statusFor('pantry:read')).toBe(200)
    expect((await openEvents(address, elin, { query: '?after=soon' })).status).toBe(400)
    expect((await openEvents(address, elin, { headers: { 'grotti-app-version': '0.0.1' } })).status).toBe(426)
  })

  it('ends when the person signs out or takes the app’s access back', async () => {
    const { address, ask, deps, send, elin, list_id } = await serving()
    const app = makeApp(deps, elin, { rights: ['lists:read'], lists: [list_id] })
    const [ofApp, ofElin] = [await openEvents(address, app, { by: 'app' }), await openEvents(address, elin)]
    await send(elin, 'DELETE', `/api/me/apps/${app.id}`)
    await ofApp.ended
    expect(await ask(elin, 'get_me', {})).toMatchObject({ name: 'Elin Ek' })

    await send(elin, 'POST', '/api/auth/sign-out')
    await ofElin.ended
  })

  it('has room for 50 at a time, and closes the oldest', async () => {
    const { address, deps, nils } = await serving()
    const olle = makePerson(deps, 'Olle')
    const other = await openEvents(address, nils)
    const all = []
    for (let count = 0; count < 51; count += 1) all.push(await openEvents(address, olle))
    await all[0]?.ended

    expect((await all[1]?.next())?.kind).toBe('hello')
    expect((await other.next()).kind).toBe('hello')
  })

  it('ends for everyone when the server stops', async () => {
    const { address, app, nils } = await serving()
    const events = await openEvents(address, nils)
    await app.close()
    await events.ended
  })
})

it('ends the stream that its own person says they have left, and no other', async () => {
  const { address, elin, nils } = await serving()
  const [left, other] = ['a'.repeat(16), 'b'.repeat(16)]
  const [first, second, ofNils] = [
    await openEvents(address, elin, { query: `?stream=${left}` }),
    await openEvents(address, elin, { query: `?stream=${other}` }),
    await openEvents(address, nils, { query: `?stream=${left}` }),
  ]
  const leave = async (headers: Record<string, string>, stream = left) =>
    (await fetch(`${address}/api/events/end?stream=${stream}`, { method: 'POST', headers })).status
  const cookie = `grotti_session=${elin.token}`

  expect(await leave({})).toBe(204)
  expect(await leave({ cookie, 'sec-fetch-site': 'cross-site' })).toBe(204)
  expect(await leave({ cookie }, '')).toBe(400)
  expect((await first.next()).kind).toBe('hello')
  expect(first.left).toEqual([])
  expect(await leave({ cookie })).toBe(204)
  await first.ended

  await fetch(`${address}/api/lists`, {
    method: 'POST',
    headers: { cookie: `grotti_session=${nils.token}`, 'content-type': 'application/json' },
    body: '{"name":"Ny","household_id":null}',
  })
  expect((await ofNils.nextOf('change')).kind).toBe('list_added')
  expect((await second.next()).kind).toBe('hello')
})

it('says something every 5 seconds, so that a proxy notices who has left and nobody hangs up', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const { address, nils } = await serving()
  const events = await openEvents(address, nils)
  expect((await events.next()).kind).toBe('hello')
  vi.advanceTimersByTime(5000)
  expect(await events.next()).toEqual({ kind: 'seen', id: 0, data: { seen: 0 } })
})
