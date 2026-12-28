import path from 'node:path'
import { expect, it } from 'vitest'

import { createDb } from '../db/client.ts'
import { runMigrations } from '../db/migrate.ts'
import { tempDir, testDeps } from '../testing/harness.ts'
import { setupCode } from './setup.ts'

it('makes a code that is easy to read and type', () => {
  expect(setupCode(testDeps().db)).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/)
})

it('makes a different code for each server', () => {
  expect(setupCode(testDeps().db)).not.toBe(setupCode(testDeps().db))
})

it('keeps the code when the server starts again', { timeout: 30_000 }, () => {
  const file = path.join(tempDir(), 'grotti.sqlite')
  const start = () => {
    const handle = createDb(file)
    runMigrations(handle)
    const code = setupCode(handle.db)
    handle.close()

    return code
  }

  expect(start()).toBe(start())
})
