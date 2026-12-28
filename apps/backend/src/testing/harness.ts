import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Deps } from '../deps.ts'

import { readConfig } from '../config.ts'
import { createDb } from '../db/client.ts'
import { runMigrations } from '../db/migrate.ts'
import { createAttempts } from '../services/attempts.ts'
import { createLive } from '../services/live.ts'
import { createRenewals } from '../services/renewals.ts'
import { readKey } from '../services/secrets.ts'

export const tempDir = () => mkdtempSync(path.join(tmpdir(), 'grotti-test-'))

export const testDeps = (env: Record<string, string> = {}, overrides: Partial<Deps> = {}): Deps => {
  const handle = createDb(':memory:')
  runMigrations(handle)

  const config = readConfig({ DATA_DIR: tempDir(), ...env })
  const now = overrides.now ?? (() => new Date())

  return {
    db: handle.db,
    config,
    android_app: null,
    now,
    key: readKey(config.data_dir),
    attempts: createAttempts(now),
    live: createLive(),
    renewals: createRenewals(),
    fetch: () => Promise.reject(new Error('Tests ask nobody else unless they say so')),
    send_mail: () => Promise.reject(new Error('Tests send no mail unless they say so')),
    ask_outside: () => Promise.reject(new Error('Tests do not ask the outside')),
    ...overrides,
  }
}
