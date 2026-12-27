import { expect, it } from 'vitest'

import { readConfig } from './config.ts'

it('starts without any settings', () => {
  expect(readConfig({})).toMatchObject({ port: 3000, build: 'dev' })
})

it('refuses a port that is not one', () => {
  expect(() => readConfig({ PORT: 'http' })).toThrow('PORT')
  expect(readConfig({ PORT: '8080' }).port).toBe(8080)
})
