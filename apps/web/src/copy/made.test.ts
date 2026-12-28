import { expect, it } from 'vitest'

import type { Noted } from './made.ts'

import { emptyCopy } from './copy.ts'
import { notesIn, withNoted } from './made.ts'

const noted = (id: string, made_at: string, person_id = 'elin', nth = 0): Noted => ({
  person_id,
  nth,
  waiting: {
    operation: 'tick_item',
    input: { list_id: 'list', item_id: id },
    id,
    made_at,
    seen: 3,
    version: '0.1.0',
    refused: null,
  },
})

const [early, late] = [noted('early', '2026-12-27T14:30:00.000Z'), noted('late', '2026-12-27T14:30:00.001Z')]

const elins = { ...emptyCopy, person: { id: 'elin', name: 'Elin Ek' } }

const makeStorage = (): Storage => {
  const held = Object.create({
    getItem: (key: string) => held[key] ?? null,
    setItem: (key: string, value: string) => {
      held[key] = value
    },
    removeItem: (key: string) => {
      delete held[key]
    },
  })

  return held
}

it('reads what was noted and not forgotten, and nothing else', () => {
  const storage = makeStorage()
  storage.setItem('grotti_household', 'Ekbacken')
  storage.setItem('grotti_made broken', '{')
  storage.setItem('grotti_made strange', '{"person_id":"elin"}')
  const notes = notesIn(() => storage)
  notes.write([early, late])
  expect(notes.read()).toEqual([early, late])
  notes.forget(['early'])

  expect(notes.read()).toEqual([late])
})

it('goes on without notes when the browser allows none', () => {
  const notes = notesIn(() => {
    throw new Error('Not allowed')
  })
  notes.write([early])
  notes.forget(['early'])

  expect(notes.read()).toEqual([])
})

it('puts what was lost last in the queue, in the order it was made', () => {
  const before = { ...elins, waiting: [noted('before', '2026-12-27T14:00:00.000Z').waiting] }

  expect(withNoted(before, [late, early], '0.2.0').waiting).toEqual([
    ...before.waiting,
    { ...early.waiting, version: '0.2.0' },
    { ...late.waiting, version: '0.2.0' },
  ])

  const together = [1, 0].map((nth) => noted(`${nth}`, early.waiting.made_at, 'elin', nth))
  expect(withNoted(elins, together, '0.1.0').waiting.map(({ id }) => id)).toEqual(['0', '1'])
})

it('adds nothing twice, and nothing that somebody else made', () => {
  const before = { ...elins, waiting: [early.waiting] }

  expect(withNoted(before, [early], '0.1.0')).toBe(before)
  expect(withNoted(elins, [noted('olles', '2026-12-27T14:30:00.000Z', 'olle')], '0.1.0')).toBe(elins)
  expect(withNoted(emptyCopy, [early], '0.1.0')).toBe(emptyCopy)
})
