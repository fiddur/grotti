import { expect, it } from 'vitest'

import { insisting } from './api.ts'

const refusing = (error: string, times: number) => {
  const state = { tries: 0 }
  const act = async () => {
    state.tries += 1
    if (state.tries <= times) throw Object.assign(new Error(error), { refusal: { error } })

    return 'saved'
  }

  return { state, act }
}

it('tries again when someone changed the same just then, but not for ever and not for anything else', async () => {
  const twice = refusing('conflict', 2)
  expect(await insisting(twice.act)).toBe('saved')
  expect(twice.state.tries).toBe(3)

  const always = refusing('conflict', Infinity)
  await expect(insisting(always.act)).rejects.toThrow('conflict')
  expect(always.state.tries).toBe(5)

  const other = refusing('not_allowed', 1)
  await expect(insisting(other.act)).rejects.toThrow('not_allowed')
  expect(other.state.tries).toBe(1)
})
