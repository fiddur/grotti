import path from 'node:path'

import { readConfig } from '../config.ts'
import { createDb } from '../db/client.ts'
import { runMigrations } from '../db/migrate.ts'
import { newSetupCode } from '../services/recovery.ts'

const handle = createDb(path.join(readConfig(process.env).data_dir, 'grotti.sqlite'))

try {
  runMigrations(handle)
  console.info(newSetupCode(handle.db, process.argv[2], new Date()))
} catch (failure) {
  console.error(failure instanceof Error ? failure.message : failure)
  process.exitCode = 1
} finally {
  handle.close()
}
