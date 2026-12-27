import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Deps } from '../deps.ts'

import { readConfig } from '../config.ts'
import { createDb } from '../db/client.ts'
import { runMigrations } from '../db/migrate.ts'

export const tempDir = () => mkdtempSync(path.join(tmpdir(), 'grotti-test-'))

export const testDeps = (env: Record<string, string> = {}, overrides: Partial<Deps> = {}): Deps => {
  const handle = createDb(':memory:')
  runMigrations(handle)

  return {
    db: handle.db,
    config: readConfig({ DATA_DIR: tempDir(), ...env }),
    android_app: null,
    now: () => new Date(),
    ...overrides,
  }
}
