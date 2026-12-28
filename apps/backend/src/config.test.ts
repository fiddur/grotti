import { expect, it } from 'vitest'

import { readConfig } from './config.ts'
import { packageVersion } from './version.ts'

it('starts without any settings', () => {
  expect(readConfig({})).toMatchObject({ port: 3000, build: 'dev' })
})

it('has the version in package.json, unless the build was given one', () => {
  expect(readConfig({ GROTTI_VERSION: '' }).version).toBe(packageVersion)
  expect(readConfig({ GROTTI_VERSION: '0.1.57' }).version).toBe('0.1.57')
})

it('refuses a port that is not one', () => {
  expect(() => readConfig({ PORT: 'http' })).toThrow('PORT')
  expect(() => readConfig({ PORT: '0' })).toThrow('PORT')
  expect(readConfig({ PORT: '8080' }).port).toBe(8080)
})

it('takes an empty setting as one that is not made', () => {
  expect(readConfig({ PORT: '', SOURCE_URL: '', APK_ID: '' })).toEqual(readConfig({}))
})
