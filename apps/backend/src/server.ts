import path from 'node:path'

import { buildApp } from './app.ts'
import { readConfig } from './config.ts'
import { createDb } from './db/client.ts'
import { runMigrations } from './db/migrate.ts'
import { setupCode } from './services/setup.ts'
import { readAndroidApp } from './services/versions.ts'

const config = readConfig(process.env)

const openDb = () => {
  try {
    return createDb(path.join(config.data_dir, 'grotti.sqlite'))
  } catch (cause) {
    throw new Error(
      `Grotti cannot use ${config.data_dir}. The folder must be writable for user ${process.getuid?.()}.`,
      { cause },
    )
  }
}

const handle = openDb()
runMigrations(handle)

const android_app = readAndroidApp(config.apk_file)
const app = buildApp({ db: handle.db, config, android_app }, { logger: true })

const stop = async () => {
  await app.close()
  handle.close()
  process.exit(0)
}

process.on('SIGTERM', () => void stop())
process.on('SIGINT', () => void stop())

await app.listen({ port: config.port, host: '0.0.0.0' })

if (android_app === null) app.log.info('This server carries no Android app')
app.log.info(`Setup code: ${setupCode(handle.db)}`)
