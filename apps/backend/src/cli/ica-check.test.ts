import { expect, it } from 'vitest'

import { makeIca } from '../testing/ica.ts'
import {
  type CheckDeps,
  checkIca,
  differences,
  personalNumberIn,
  TEST_TITLE,
  withoutPrivate,
} from './ica-check.ts'

const now = () => new Date('2026-12-28T08:00:00Z')

const checking = () => {
  const ica = makeIca(now)
  ica.add('Hemliga listan', [{ productName: 'Present till Elin', quantity: 1, unit: 'st' }])
  const said: string[] = []
  const asked: string[] = []
  const answers = [ica.person.number, ica.person.password]
  const stopping = new AbortController()
  const deps: CheckDeps = {
    ask: ica.ask,
    now,
    stopped: stopping.signal,
    say: (line) => said.push(line),
    askHidden: async (question) => {
      asked.push(question)

      return answers.shift() ?? ''
    },
    askLine: async () => '',
  }

  return { ica, deps, said, asked, answers, stopping, text: () => said.join('\n') }
}

it('goes through everything, leaves nothing behind and signs out', async () => {
  const { ica, deps, text } = checking()
  const before = structuredClone(ica.lists)

  expect([await checkIca(deps), text()]).toEqual([true, expect.stringContaining('All steps were tried')])
  expect(ica.lists).toEqual(before)
  expect(ica.refresh.size).toBe(0)
  expect(text()).toContain('Your own lists: 1 of 1 are exactly as before')
  expect(text()).toContain('Milk is on the list 1 time(s)')
  expect(text()).toContain('bread there, bag ticked, cardamom gone')
  expect(text()).toContain('A thing has: articleGroupId: whole number')
})

it('never says who it is, the password, a key or what is on the lists', async () => {
  const { ica, deps, text } = checking()
  const given: string[] = []
  const ask: CheckDeps['ask'] = async (url, sent) => {
    const answer = await ica.ask(url, sent)
    const body = await answer.clone().text()
    given.push(
      ...[...body.matchAll(/"(?:\w+_token|client_\w+|offlineId)":"([^"]+)"/g)].map(([, value = '']) => value),
    )

    return answer
  }
  await checkIca({ ...deps, ask })

  expect(given.length).toBeGreaterThan(10)
  for (const secret of [ica.person.number, ica.person.number.slice(2), ica.person.password, ...given]) {
    expect(text()).not.toContain(secret)
  }
  expect(text()).not.toMatch(/Hemliga|Present|Elin/)
})

it('sends the personnummer and the password once, only to the sign-in page', async () => {
  const { ica, deps } = checking()
  await checkIca(deps)

  const password = new URLSearchParams({ p: ica.person.password }).toString().slice(2)
  const told = ica.seen.filter(({ url, body }) => `${url} ${body}`.includes(ica.person.number))
  expect(told.map(({ url }) => url)).toEqual(['https://ims.icagruppen.se/authn/authenticate/IcaCustomers'])
  expect(ica.seen.filter(({ body }) => body.includes(password))).toEqual(told)
})

it('tries a wrong password only once, and does not repeat what the page says', async () => {
  const { ica, deps, answers, text } = checking()
  answers[1] = 'gissning'

  expect(await checkIca(deps)).toBe(false)
  expect(ica.seen.filter(({ body }) => body.includes('gissning'))).toHaveLength(1)
  expect(text()).toContain('a word for wrong')
  expect(text()).not.toContain(ica.person.number)
  expect(text()).not.toContain('gissning')
})

it('asks for nothing when ICA does not answer from here', async () => {
  const abroad = checking()
  abroad.ica.held.is_in_sweden = false
  const offline = checking()
  offline.ica.held.is_down = true

  expect([await checkIca(abroad.deps), await checkIca(offline.deps)]).toEqual([false, false])
  expect([...abroad.asked, ...offline.asked]).toEqual([])
  expect(abroad.text()).toContain('only answers from Sweden')
})

it('asks again for a personnummer that cannot be right, before anything is sent', async () => {
  const { deps, answers, asked } = checking()
  answers.unshift('199001019803', '123')

  expect(await checkIca(deps)).toBe(true)
  expect(asked.filter((question) => question.startsWith('Personnummer'))).toHaveLength(3)
})

it('removes the test list when it is stopped in the middle', async () => {
  const { ica, deps, stopping, text } = checking()
  const askLine = async () => {
    stopping.abort()
    throw new Error('stopped')
  }

  expect(await checkIca({ ...deps, askLine })).toBe(false)
  expect(ica.lists.map(({ title }) => title)).toEqual(['Hemliga listan'])
  expect(text()).toContain('Stopped, as you asked.')
})

it('says what is left when the test list cannot be removed', async () => {
  const { ica, deps, text } = checking()
  const ask: CheckDeps['ask'] = async (url, sent) =>
    sent.method === 'DELETE' ? new Response(null, { status: 500 }) : ica.ask(url, sent)

  expect(await checkIca({ ...deps, ask })).toBe(false)
  expect(text()).toContain(`The list “${TEST_TITLE}” may still be there`)
})

it('hides a number in what ICA says when it refuses to make a list', async () => {
  const { ica, deps, text } = checking()
  ica.held.makes_lists = false

  expect(await checkIca(deps)).toBe(false)
  expect(text()).toContain('No more lists for [number]')
  expect(ica.refresh.size).toBe(0)
})

it('never follows ICA to another server', async () => {
  const { ica, deps, text } = checking()
  const asked: string[] = []
  const ask: CheckDeps['ask'] = async (url, sent) => {
    asked.push(new URL(url).host)

    return url.includes('/authn/')
      ? new Response(null, { status: 302, headers: { location: 'https://ica.example.org/in' } })
      : ica.ask(url, sent)
  }

  expect(await checkIca({ ...deps, ask })).toBe(false)
  expect(asked).not.toContain('ica.example.org')
  expect(text()).toContain('ICA pointed to another server, ica.example.org')
})

it('reads a personnummer in every common form', () => {
  const read = (given: string) => personalNumberIn(given, now())

  expect(['19900101-9802', '900101-9802', '199001019802', '9001019802', '900101+9802'].map(read)).toEqual([
    '199001019802',
    '199001019802',
    '199001019802',
    '199001019802',
    '189001019802',
  ])
  expect(['', '900101980', '9001019803', 'nittio'].map(read)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ])
})

it('hides numbers, keys and addresses, but shows times and amounts', () => {
  const text = `a 199001019802 b 900101-9802 c elin@example.org d ${'x1'.repeat(20)} e 2026-12-28T08:00:00Z f 1.5`

  expect(withoutPrivate(text)).toBe('a [number] b [number] c [address] d [key] e 2026-12-28T08:00:00Z f 1.5')
})

it('tells what ICA made of a thing', () => {
  expect(differences({ unit: 'l' }, { id: 1, unit: 'l' })).toBe('kept just as it was sent')
  expect(differences({ unit: 'l' }, { id: 1, unit: 'L', quantity: null })).toBe(
    'unit "l" became "L"; quantity nothing became null',
  )
})
