import { describe, expect, it, vi } from 'vitest'

import type { Deps } from '../deps.ts'
import type { Someone } from '../testing/people.ts'

import { buildApp } from '../app.ts'
import { challenge, recipeSource } from '../db/schema.ts'
import { SESSION_COOKIE } from '../gateway/request.ts'
import { makeByggvir } from '../testing/byggvir.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp } from '../testing/people.ts'
import { saveSettings } from './settings.ts'

const HOUR = 60 * 60 * 1000

const open = (overrides: Partial<Deps> = {}) => {
  const clock = { at: Date.parse('2026-12-27T12:00:00Z') }
  const now = () => new Date(clock.at)
  const byggvir = makeByggvir(undefined, now)
  const house = openHouse({ now, ask_outside: byggvir.ask_outside, ...overrides })
  const app = buildApp(house.deps)

  const goBack = async (someone: Someone | null, url: string) => {
    const headers = someone === null ? {} : { cookie: `${SESSION_COOKIE}=${someone.token}` }
    const answer = await app.inject({ method: 'GET', url, headers })

    return answer.headers.location
  }
  const connect = async (someone: Someone) => {
    const { url } = await house.ask(someone, 'connect_recipe_source', { address: byggvir.address })
    const answer = await goBack(someone, byggvir.approve(url))
    const { sources } = await house.ask(someone, 'list_recipe_sources', {})

    return { answer, source_id: sources[0]?.id ?? '' }
  }

  return { ...house, byggvir, clock, app, goBack, connect }
}

const askedFor = ({ byggvir: { seen } }: ReturnType<typeof open>, path: string) =>
  seen.filter((one) => one.path === path)

describe('connecting a Byggvir', () => {
  it('sends the person there to say yes to reading, and keeps what comes back sealed', async () => {
    const house = open()
    const { ask, elin, byggvir, db, goBack } = house
    const { url } = await ask(elin, 'connect_recipe_source', { address: `${byggvir.address}/r/grot?a=b` })
    const asked = new URL(url)

    expect(asked.origin + asked.pathname).toBe('https://byggvir.example.org/oauth/authorize')
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      response_type: 'code',
      scope: 'recipes:read',
      redirect_uri: 'https://grotti.example.org/api/recipe-sources/callback',
      code_challenge_method: 'S256',
    })
    expect(await goBack(elin, byggvir.approve(url))).toBe('/account?byggvir=connected')
    expect(await ask(elin, 'list_recipe_sources', {})).toMatchObject({
      sources: [{ address: byggvir.address, state: 'connected', connected_at: '2026-12-27T12:00:00.000Z' }],
      can_connect: true,
      any_address: true,
      addresses: [],
    })
    const saved = JSON.stringify([db.select().from(recipeSource).all(), db.select().from(challenge).all()])
    for (const token of [...byggvir.access.keys(), ...byggvir.refresh]) expect(saved).not.toContain(token)
  })

  it('is one’s own: nobody else sees it, reads from it or removes it', async () => {
    const { ask, answerTo, elin, maja, sten, connect, byggvir } = open()
    const { source_id } = await connect(elin)
    const { id: recipe_id } = byggvir.add({ title: 'Gröt', ingredients: [] })

    for (const other of [maja, sten]) {
      expect((await ask(other, 'list_recipe_sources', {})).sources).toEqual([])
      expect((await ask(other, 'search_recipes', {})).recipes).toEqual([])
      expect(await answerTo(other, 'search_recipes', { source_id })).toBe('not_found')
      expect(await answerTo(other, 'get_recipe', { source_id, recipe_id })).toBe('not_found')
      expect(await answerTo(other, 'disconnect_recipe_source', { source_id })).toBe('not_found')
    }
    expect((await ask(elin, 'get_recipe', { source_id, recipe_id })).recipe.title).toBe('Gröt')
  })

  it('is refused for someone else than the one who started, and for an answer that is used twice', async () => {
    const { ask, elin, maja, byggvir, goBack } = open()
    const start = async () => {
      const { url } = await ask(elin, 'connect_recipe_source', { address: byggvir.address })

      return byggvir.approve(url)
    }

    expect(await goBack(maja, await start())).toBe('/account?byggvir=other_person')
    expect(await goBack(null, await start())).toBe('/account?byggvir=other_person')
    const back = await start()
    expect(await goBack(elin, back)).toBe('/account?byggvir=connected')
    expect(await goBack(elin, back)).toBe('/account?byggvir=too_late')
    expect((await ask(maja, 'list_recipe_sources', {})).sources).toEqual([])
  })

  it('is finished in the app when it was started there, whoever is signed in in the browser', async () => {
    const { ask, answerTo, deps, elin, maja, byggvir, goBack } = open()
    const [phone, other] = [elin, maja].map((one) =>
      makeApp(deps, one, { kind: 'phone', rights: ['recipes:read', 'account:write'] }),
    )
    if (phone === undefined || other === undefined) throw new Error('No phones')
    const start = async () => {
      const { url } = await ask(phone, 'connect_recipe_source', { address: byggvir.address })

      return byggvir.approve(url)
    }
    const comeBack = async (someone: Someone | null) => {
      const page = new URL((await goBack(someone, await start())) ?? '', 'https://grotti.example.org')
      expect(page.pathname).toBe('/app/byggvir')
      const { state = '', ...rest } = Object.fromEntries(new URLSearchParams(page.hash.slice(1)))

      return { state, ...rest }
    }
    const finish = (someone: Someone, input: { state: string; error?: string }) =>
      ask(someone, 'finish_recipe_source', input)

    expect(await finish(phone, await comeBack(null))).toEqual({ answer: 'connected' })
    expect((await ask(elin, 'list_recipe_sources', {})).sources).toMatchObject([{ address: byggvir.address }])

    const twice = await comeBack(maja)
    expect(await finish(other, twice)).toEqual({ answer: 'other_person' })
    expect(await finish(phone, twice)).toEqual({ answer: 'too_late' })
    expect((await ask(maja, 'list_recipe_sources', {})).sources).toEqual([])

    const { state } = await comeBack(elin)
    expect(await finish(phone, { state, error: 'access_denied' })).toEqual({ answer: 'said_no' })
    expect(await goBack(null, `/api/recipe-sources/callback?state=${state}&code=x`)).toBe(
      `/app/byggvir#state=${state}&code=x`,
    )
    expect(await answerTo(phone, 'finish_recipe_source', await comeBack(elin))).toBe('yes')
    expect(await answerTo(phone, 'finish_recipe_source', { state: (await comeBack(elin)).state })).toBe(
      'other_server_failed',
    )
  })

  it('tells what went wrong', async () => {
    const { ask, elin, byggvir, clock, goBack } = open()
    const start = async () => (await ask(elin, 'connect_recipe_source', { address: byggvir.address })).url
    const stateOf = (url: string) => new URL(url).searchParams.get('state') ?? ''

    const no = `/api/recipe-sources/callback?error=access_denied&state=${stateOf(await start())}`
    expect(await goBack(elin, no)).toBe('/account?byggvir=said_no')

    const other = byggvir.approve(await start()).replace('byggvir.example.org', 'evil.example.org')
    expect(await goBack(elin, other)).toBe('/account?byggvir=failed')

    const late = byggvir.approve(await start())
    clock.at += 11 * 60 * 1000
    expect(await goBack(elin, late)).toBe('/account?byggvir=too_late')
    expect((await ask(elin, 'list_recipe_sources', {})).sources).toEqual([])
  })

  it('goes only where the superadmin lets it', async () => {
    const { answerTo, elin, db, byggvir } = open()
    const tried = (address: string) => answerTo(elin, 'connect_recipe_source', { address })

    expect(await tried('http://byggvir.example.org')).toBe('not_allowed')
    saveSettings(db, { byggvir_any_address: false })
    expect(await tried(byggvir.address)).toBe('not_allowed')
    saveSettings(db, { byggvir_addresses: [`${byggvir.address}/`] })
    expect(await tried(byggvir.address)).toBe('yes')
    saveSettings(db, { byggvir_on: false })
    expect(await tried(byggvir.address)).toBe('conflict')
  })

  it('trusts an address without https, or on the own network, only when it is listed', async () => {
    const trusted: (boolean | undefined)[] = []
    const { ask_outside, address } = makeByggvir('http://10.0.0.7:3000')
    const { answerTo, elin, db } = open({
      ask_outside: (url, asking) => {
        trusted.push(asking.is_trusted)

        return ask_outside(url, asking)
      },
    })
    const tried = () => answerTo(elin, 'connect_recipe_source', { address })

    expect(await tried()).toBe('not_allowed')
    expect(trusted).toEqual([])
    saveSettings(db, { byggvir_addresses: [address] })
    expect(await tried()).toBe('yes')
    expect(new Set(trusted)).toEqual(new Set([true]))
  })

  it('refuses a server that points somewhere else', async () => {
    const { ask_outside } = makeByggvir('https://evil.example.org')
    const { answerTo, elin } = open({
      ask_outside: (url, asking) => ask_outside(new URL(url.pathname, 'https://evil.example.org'), asking),
    })

    expect(await answerTo(elin, 'connect_recipe_source', { address: 'https://byggvir.example.org' })).toBe(
      'other_server_failed',
    )
  })

  it('needs a right that no other app can have', async () => {
    const { ask, answerTo, db, deps, elin, byggvir } = open()
    saveSettings(db, { byggvir_addresses: ['http://10.0.0.7:3000'] })
    const app = makeApp(deps, elin, { rights: ['recipes:read', 'account:write'] })

    expect((await ask(app, 'list_recipe_sources', {})).addresses).toEqual([])
    expect((await ask(elin, 'list_recipe_sources', {})).addresses).toEqual(['http://10.0.0.7:3000'])
    expect(await answerTo(app, 'connect_recipe_source', { address: byggvir.address })).toBe('not_allowed')
    expect(await answerTo(app, 'disconnect_recipe_source', { source_id: 'a' })).toBe('not_allowed')
    expect(await answerTo(makeApp(deps, elin, { rights: ['lists:read'] }), 'search_recipes', {})).toBe(
      'not_allowed',
    )
  })

  it('takes the approval back when it is disconnected, and when it is connected again', async () => {
    const { ask, elin, byggvir, connect } = open()
    const { source_id } = await connect(elin)
    const [first] = byggvir.refresh
    expect((await connect(elin)).source_id).toBe(source_id)
    await vi.waitFor(() => expect(byggvir.refresh.size).toBe(1))
    expect([...byggvir.refresh]).not.toEqual([first])

    await ask(elin, 'disconnect_recipe_source', { source_id })
    expect((await ask(elin, 'list_recipe_sources', {})).sources).toEqual([])
    await vi.waitFor(() => expect(byggvir.refresh.size).toBe(0))
  })

  it('takes the approval back also when Byggvir has been turned off', async () => {
    const { ask, db, elin, byggvir, connect } = open()
    const { source_id } = await connect(elin)
    saveSettings(db, { byggvir_on: false, byggvir_any_address: false })
    byggvir.seen.length = 0

    await ask(elin, 'disconnect_recipe_source', { source_id })
    await vi.waitFor(() => expect(byggvir.refresh.size).toBe(0))
    expect(byggvir.seen.map(({ is_trusted }) => is_trusted)).toEqual([false, false])
  })

  it('does not trust an address any more, also not to take the approval back, once it is off the list', async () => {
    const { ask, db, elin, byggvir, connect } = open()
    saveSettings(db, { byggvir_addresses: [byggvir.address] })
    const { source_id } = await connect(elin)
    expect(byggvir.seen.every(({ is_trusted }) => is_trusted)).toBe(true)
    saveSettings(db, { byggvir_addresses: [] })
    byggvir.seen.length = 0

    await ask(elin, 'disconnect_recipe_source', { source_id })
    await vi.waitFor(() => expect(byggvir.seen).toHaveLength(2))
    expect(byggvir.seen.some(({ is_trusted }) => is_trusted)).toBe(false)
  })
})

describe('reading from a Byggvir', () => {
  it('refuses more than a Byggvir would answer', async () => {
    const { ask, answerTo, elin, connect, byggvir } = open()
    await connect(elin)
    const found = (recipes: number, categories: number) =>
      Array.from({ length: recipes }, (_, at) => ({
        id: `recipe-${at}`,
        slug: `recipe-${at}`,
        title: 'Soppa',
        is_public: true,
        is_draft: false,
        categories: Array.from({ length: categories }, () => ({ name: 'Middag' })),
      }))

    byggvir.held.found = [...found(1, 50), ...found(199, 1)]
    expect((await ask(elin, 'search_recipes', {})).recipes.length).toBeGreaterThan(0)
    byggvir.held.found = found(201, 1)
    expect(await answerTo(elin, 'search_recipes', {})).toBe('other_server_failed')
    byggvir.held.found = found(1, 51)
    expect(await answerTo(elin, 'search_recipes', {})).toBe('other_server_failed')
  })

  it('renews the token once, however many ask at the same time', async () => {
    const house = open()
    const { ask, elin, connect, clock } = house
    await connect(elin)
    const renewals = () => askedFor(house, '/oauth/token').length - 1

    await ask(elin, 'search_recipes', {})
    expect(renewals()).toBe(0)
    clock.at += HOUR
    await Promise.all([1, 2, 3, 4].map(() => ask(elin, 'search_recipes', {})))
    expect(renewals()).toBe(1)
  })

  it('renews once when Byggvir forgets the token early', async () => {
    const house = open()
    const { ask, elin, connect, byggvir } = house
    await connect(elin)
    byggvir.access.clear()

    await Promise.all([1, 2, 3].map(() => ask(elin, 'search_recipes', {})))
    expect(askedFor(house, '/oauth/token')).toHaveLength(2)
  })

  it('asks the person to connect again when the approval is gone', async () => {
    const { ask, answerTo, elin, connect, byggvir, clock } = open()
    const { source_id } = await connect(elin)
    byggvir.refresh.clear()
    clock.at += HOUR

    expect(await answerTo(elin, 'search_recipes', {})).toBe('conflict')
    expect((await ask(elin, 'list_recipe_sources', {})).sources).toMatchObject([{ state: 'sign_in_again' }])
    expect((await connect(elin)).source_id).toBe(source_id)
    expect(await answerTo(elin, 'search_recipes', {})).toBe('yes')
  })

  it('keeps the approval when Byggvir is only away for a while', async () => {
    const { ask, answerTo, elin, connect, byggvir, clock } = open()
    await connect(elin)
    clock.at += HOUR
    byggvir.held.is_down = true

    expect(await answerTo(elin, 'search_recipes', {})).toBe('other_server_failed')
    byggvir.held.is_down = false
    expect(await answerTo(elin, 'search_recipes', {})).toBe('yes')
    expect((await ask(elin, 'list_recipe_sources', {})).sources).toMatchObject([{ state: 'connected' }])
  })

  it('leaves no approval behind when it is disconnected during a renewal', async () => {
    const house = open()
    const { ask, answerTo, elin, connect, byggvir, clock } = house
    const { source_id } = await connect(elin)
    clock.at += HOUR
    const gate = Promise.withResolvers<void>()
    byggvir.held.wait = () => gate.promise
    const reading = answerTo(elin, 'search_recipes', {})
    await ask(elin, 'disconnect_recipe_source', { source_id })
    gate.resolve()

    expect(await reading).toBe('not_found')
    await vi.waitFor(() => expect(byggvir.refresh.size).toBe(0))
    expect((await ask(elin, 'list_recipe_sources', {})).sources).toEqual([])
  })

  it('shows what one Byggvir has when another does not answer', async () => {
    const others = makeByggvir('https://mat.example.org')
    const own = makeByggvir()
    const { ask, elin, goBack } = open({
      ask_outside: (url, asking) => (url.origin === others.address ? others : own).ask_outside(url, asking),
    })
    for (const { address, approve } of [own, others]) {
      const { url } = await ask(elin, 'connect_recipe_source', { address })
      await goBack(elin, approve(url))
    }
    own.add({ title: 'Ärtsoppa', ingredients: [] })
    others.add({ title: 'Bröd', ingredients: [] })

    const both = await ask(elin, 'search_recipes', {})
    expect(both.recipes.map(({ title }) => title)).toEqual(['Bröd', 'Ärtsoppa'])
    expect(both.unanswered).toEqual([])
    others.held.is_down = true
    const { recipes, unanswered } = await ask(elin, 'search_recipes', {})
    expect(recipes.map(({ title }) => title)).toEqual(['Ärtsoppa'])
    expect(unanswered).toHaveLength(1)
  })

  it('gives a recipe without its headings, and says who may see it', async () => {
    const { ask, answerTo, elin, connect, byggvir } = open()
    const { source_id } = await connect(elin)
    const { id: recipe_id } = byggvir.add({
      title: 'Risgrynsgröt',
      ingredients: ['Till gröten', { food: 'mjölk', amount: 1, unit: 'l' }],
    })
    byggvir.add({ title: 'Kladdkaka', is_public: true, ingredients: [{ food: 'smör' }] })

    expect(await ask(elin, 'get_recipe', { source_id, recipe_id })).toMatchObject({
      recipe: {
        title: 'Risgrynsgröt',
        categories: ['Gröt'],
        is_private: true,
        url: 'https://byggvir.example.org/r/risgrynsgr%C3%B6t',
      },
      servings: 4,
      servings_text: 'portioner',
      ingredients: [{ name: 'mjölk', amount: 1, amount_max: null, unit: 'l' }],
    })
    expect((await ask(elin, 'search_recipes', { q: 'smör' })).recipes).toMatchObject([
      { title: 'Kladdkaka', is_private: false },
    ])
    expect(await answerTo(elin, 'get_recipe', { source_id, recipe_id: 'gone' })).toBe('not_found')
  })
})
