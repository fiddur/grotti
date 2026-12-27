import type { Right } from '@grotti/shared'

import { area, operations } from '@grotti/shared/operations'
import { ChangeStampSchema, DoneSchema } from '@grotti/shared/schemas'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import type { Deps } from '../deps.ts'
import type { Someone } from '../testing/people.ts'
import type { Handler } from './handler.ts'

import { setting } from '../db/schema.ts'
import { handlers } from '../handlers/index.ts'
import { refusalIn } from '../refusal.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makePerson } from '../testing/people.ts'
import { dispatch, runHandler } from './dispatch.ts'
import { handle, handleAsking } from './handler.ts'

const made = area({
  write: {
    method: 'POST',
    path: '/api/write',
    about: 'Write.',
    needs: 'sign_in',
    reads: false,
    input: z.object({ key: z.string(), fail: z.boolean().optional(), change: ChangeStampSchema.optional() }),
    output: z.object({ key: z.string(), count: z.int() }),
  },
  ask: {
    method: 'POST',
    path: '/api/ask',
    about: 'Ask, then write.',
    needs: 'sign_in',
    reads: false,
    asks_others: true,
    input: z.object({ key: z.string(), change: ChangeStampSchema.optional() }),
    output: DoneSchema,
  },
})

const stamp = (id: string) => ({ id, made_at: '2026-12-27T12:00:00Z', seen: 0 })

const errorOf = async (asked: Promise<unknown>): Promise<string> => {
  try {
    await asked

    return 'none'
  } catch (failure) {
    return refusalIn(failure)?.error ?? 'failed'
  }
}

const countOf = ({ db }: Deps) => db.select().from(setting).all().length

const write = handle(made.write, ({ deps }, { key, fail }) => {
  deps.db.insert(setting).values({ key, value: key }).run()
  if (fail === true) throw new Error('No')

  return { key, count: countOf(deps), secret: 'not in the schema' }
})

const run = (
  deps: Deps,
  who: Someone,
  handler: Handler,
  raw: unknown,
  name: 'add_items' | 'tick_item' = 'add_items',
) => runHandler({ deps, now: deps.now(), viewer: who.viewer() }, name, handler, raw)

describe('what is let through', () => {
  const ask = (deps: Deps, who: Someone | null, name: 'get_me' | 'get_version' | 'list_lists') =>
    errorOf(dispatch({ deps, now: deps.now(), viewer: who?.viewer() ?? null }, name, {}))

  it('needs a sign-in, except for what everyone may know', async () => {
    const deps = testDeps()

    expect(await ask(deps, null, 'get_me')).toBe('not_signed_in')
    expect(await ask(deps, null, 'list_lists')).toBe('not_signed_in')
    expect(await ask(deps, null, 'get_version')).toBe('none')
    expect(await ask(deps, makePerson(deps, 'Olle'), 'get_me')).toBe('none')
  })

  it('needs one of the rights of the operation', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle')
    const withRights = (...rights: Right[]) => ask(deps, makeApp(deps, olle, { rights }), 'list_lists')

    expect(await withRights('pantry:write')).toBe('not_allowed')
    expect(await withRights('lists:add')).toBe('not_built')
    expect(await withRights('lists:write')).toBe('not_built')
  })
})

describe('a handler', () => {
  it('stands under the name of its own operation', () => {
    for (const [name, { operation }] of Object.entries(handlers)) {
      expect([name, operation === Object.entries(operations).find(([key]) => key === name)?.[1]]).toEqual([
        name,
        true,
      ])
    }
  })

  it('answers only with what the operation promises', async () => {
    const deps = testDeps()

    expect(await run(deps, makePerson(deps, 'Olle'), write, { key: 'a' })).toEqual({ key: 'a', count: 1 })
  })

  it('refuses input of the wrong form', async () => {
    const deps = testDeps()

    expect(await errorOf(run(deps, makePerson(deps, 'Olle'), write, { key: 1 }))).toBe('bad_request')
  })

  it('writes nothing when it fails halfway', async () => {
    const deps = testDeps()

    expect(await errorOf(run(deps, makePerson(deps, 'Olle'), write, { key: 'a', fail: true }))).toBe('failed')
    expect(countOf(deps)).toBe(0)
  })
})

describe('a change that is sent again', () => {
  const change = stamp('0123456789abcdef')

  it('is done once and gets the first answer', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle')
    const first = await run(deps, olle, write, { key: 'a', change })
    await run(deps, olle, write, { key: 'b' })

    expect(await run(deps, olle, write, { key: 'a', change })).toEqual(first)
    expect(countOf(deps)).toBe(2)
  })

  it('is done when it failed the first time', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle')
    await errorOf(run(deps, olle, write, { key: 'a', fail: true, change }))

    expect(await run(deps, olle, write, { key: 'a', change })).toEqual({ key: 'a', count: 1 })
  })

  it('is refused when the id was used for something else', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle')
    await run(deps, olle, write, { key: 'a', change })

    expect(await errorOf(run(deps, olle, write, { key: 'b', change }, 'tick_item'))).toBe('conflict')
  })

  it('is another change when someone else sends the same id', async () => {
    const deps = testDeps()
    await run(deps, makePerson(deps, 'Olle'), write, { key: 'a', change })
    const maja = makePerson(deps, 'Maja')

    expect(await run(deps, maja, write, { key: 'b', change })).toEqual({ key: 'b', count: 2 })
  })

  it('is done once when it comes twice while another server is asked', async () => {
    const deps = testDeps()
    const olle = makePerson(deps, 'Olle')
    const asked = handleAsking(made.ask, async ({ deps: { db } }, { key }) => {
      await Promise.resolve()

      return () => {
        db.insert(setting).values({ key, value: key }).run()

        return { done: true as const }
      }
    })

    expect(
      await Promise.all([
        run(deps, olle, asked, { key: 'a', change }),
        run(deps, olle, asked, { key: 'a', change }),
      ]),
    ).toEqual([{ done: true }, { done: true }])
    expect(countOf(deps)).toBe(1)
  })
})
