import { chmodSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

import { tempDir } from '../testing/harness.ts'
import { KEY_FILE, readKey, seal, unseal } from './secrets.ts'

it('makes a key that only the server can read, and keeps it', () => {
  const folder = tempDir()
  const key = readKey(folder)

  expect(statSync(path.join(folder, KEY_FILE)).mode & 0o777).toBe(0o600)
  expect(readKey(folder)).toEqual(key)
  expect(readKey(tempDir())).not.toEqual(key)
})

it('does not start with a broken key', () => {
  const folder = tempDir()
  writeFileSync(path.join(folder, KEY_FILE), 'short')
  chmodSync(path.join(folder, KEY_FILE), 0o600)

  expect(() => readKey(folder)).toThrow('does not hold a key')
})

it('opens a secret only with the same key and for the same purpose', () => {
  const key = readKey(tempDir())
  const sealed = seal(key, 'email_password', 'hemligt åäö')

  expect(sealed).not.toContain('hemligt')
  expect(seal(key, 'email_password', 'hemligt åäö')).not.toBe(sealed)
  expect(unseal(key, 'email_password', sealed)).toBe('hemligt åäö')
  expect(unseal(key, 'google_client_secret', sealed)).toBeUndefined()
  expect(unseal(readKey(tempDir()), 'email_password', sealed)).toBeUndefined()
  expect(unseal(key, 'email_password', 'x')).toBeUndefined()
})
