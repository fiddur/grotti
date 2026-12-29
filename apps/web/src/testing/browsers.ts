import type { InputOf, OperationName, OperationRequest, OutputOf } from '@grotti/shared'

import { requestFor, requestWith } from '@grotti/shared'

import type { Shelf } from '../copy/shelf.ts'
import type { Making, Waiting } from '../copy/waiting.ts'

import { buildApp } from '../../../backend/src/app.ts'
import { SESSION_COOKIE } from '../../../backend/src/gateway/request.ts'
import { openHouse } from '../../../backend/src/testing/house.ts'
import { inTurn } from '../copy/alone.ts'
import { emptyCopy, withWaiting } from '../copy/copy.ts'
import { newId } from '../copy/new-id.ts'
import { memoryShelf } from '../copy/shelf.ts'
import { shownIn } from '../copy/shown.ts'
import { createStore } from '../copy/store.ts'
import { createSync } from '../copy/sync.ts'

export type House = ReturnType<typeof openHouse>

type Who = House['elin']

const START = Date.parse('2026-12-27T14:30:00.000Z')

export const openTimedHouse = () => {
  const clock = { at: START }
  const now = () => new Date(clock.at)
  const pass = (minutes: number) => {
    clock.at += minutes * 60 * 1000
  }

  return { ...openHouse({ now }), now, pass }
}

export type TimedHouse = ReturnType<typeof openTimedHouse>

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

const methodNamed = (name: string) => {
  const method = methods.find((one) => one === name)
  if (method === undefined) throw new Error(`No method ${name}`)

  return method
}

export const openBrowser = (
  house: TimedHouse,
  first: Who,
  { shelf = memoryShelf(emptyCopy), build = 'one' }: { shelf?: Shelf; build?: string } = {},
) => {
  const app = buildApp(house.deps)
  const state: {
    who: Who | null
    is_online: boolean
    loses_answers: boolean
    fails_on: string | null
    recovers_after: number
    late: number
    asked: string[]
    whenAsked: (question: string) => void
  } = {
    who: first,
    is_online: true,
    loses_answers: false,
    fails_on: null,
    recovers_after: Infinity,
    late: 0,
    asked: [],
    whenAsked: () => {},
  }

  const reach = async ({ method, url, body }: OperationRequest) => {
    state.asked.push(`${method} ${url}`)
    state.whenAsked(`${method} ${url}`)
    if (!state.is_online) throw new TypeError('Failed to fetch')
    if (state.fails_on !== null && JSON.stringify(body ?? '').includes(state.fails_on)) {
      state.recovers_after -= 1
      if (state.recovers_after <= 0) state.fails_on = null
      throw Object.assign(new Error('failed'), { refusal: { error: 'failed' } })
    }
    const { statusCode, payload } = await app.inject({
      method: methodNamed(method),
      url,
      headers: {
        origin: 'https://grotti.example.org',
        host: 'grotti.example.org',
        ...(state.who === null ? {} : { cookie: `${SESSION_COOKIE}=${state.who.token}` }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { payload: body }),
    })
    if (state.loses_answers) throw new TypeError('Failed to fetch')
    const answer = JSON.parse(payload)
    if (statusCode !== 200) throw Object.assign(new Error(payload), { refusal: answer })

    return answer
  }

  const call = <Name extends OperationName>(name: Name, input: InputOf<Name>): Promise<OutputOf<Name>> =>
    reach(requestFor(name, input))

  const send = ({ operation, input, id, made_at, seen }: Waiting) =>
    reach(requestWith(operation, { ...input, change: { id, made_at, seen } }))

  const store = createStore(shelf, emptyCopy)
  const sync = createSync({
    store,
    server: {
      call,
      send,
      signInState: () => reach({ method: 'GET', url: '/api/auth/state', body: undefined }),
    },
    build,
    now: house.now,
    alone: inTurn(),
  })

  const make = async (...all: Making[]) => {
    const at = house.now().getTime() - state.late
    const stamps = all.map((made) => ({ made, stamp: { id: newId(), at, version: '0.1.0' } }))
    await store.change((copy) =>
      stamps.reduce((changed, { made, stamp }) => withWaiting(changed, stamp, made, copy.waiting), copy),
    )
  }

  const shown = (list_id: string) => shownIn(store.now()).lists.find(({ list }) => list.id === list_id)
  const item = (name: string) =>
    shownIn(store.now())
      .lists.flatMap(({ items }) => items)
      .find((one) => one.name === name)

  const pantry = () =>
    shownIn(store.now()).pantries.find(({ household_id }) => household_id === house.household_id)
  const thing = (name: string) => pantry()?.things.find((one) => one.name === name)

  return { state, store, sync, make, shown, item, pantry, thing, catchUp: sync.catchUp }
}

export type Browser = ReturnType<typeof openBrowser>
