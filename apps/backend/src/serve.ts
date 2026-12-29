import path from 'node:path'

import type { Deps } from './deps.ts'

import { buildApp } from './app.ts'
import { readConfig } from './config.ts'
import { createDb } from './db/client.ts'
import { runMigrations } from './db/migrate.ts'
import { hasAccounts } from './services/accounts.ts'
import { carryApp } from './services/android-app.ts'
import { createAttempts } from './services/attempts.ts'
import { createIcaRounds } from './services/ica-rounds.ts'
import { createLive } from './services/live.ts'
import { sendBySmtp } from './services/mail.ts'
import { askOutside } from './services/outgoing.ts'
import { prune } from './services/prune.ts'
import { createRenewals } from './services/renewals.ts'
import { readKey } from './services/secrets.ts'
import { setupCode } from './services/setup.ts'

const PRUNE_EVERY = 6 * 60 * 60 * 1000
const ICA_EVERY = 1000
const PATIENCE = 3000
const LONGEST_STOP = 8000

export const serve = async (instead: Partial<Deps> = {}): Promise<void> => {
  const config = readConfig(process.env)

  const openDb = () => {
    try {
      return createDb(path.join(config.data_dir, 'grotti.sqlite'))
    } catch (cause) {
      throw new Error(
        `Grotti cannot open its database in ${config.data_dir}. The cause is below. If the file cannot be opened, check that user ${process.getuid?.()} may write in the folder.`,
        { cause },
      )
    }
  }

  const handle = openDb()
  runMigrations(handle)

  const android_app = carryApp(config.apk_file)
  const now = () => new Date()
  const deps: Deps = {
    db: handle.db,
    config,
    android_app,
    now,
    key: readKey(config.data_dir),
    attempts: createAttempts(now),
    live: createLive(),
    renewals: createRenewals(),
    fetch,
    ask_outside: askOutside,
    send_mail: sendBySmtp,
    ...instead,
  }
  const app = buildApp(deps, { logger: true })

  const pruneNow = () => {
    try {
      prune(handle.db, now())
    } catch (failure) {
      app.log.error(failure, 'Could not forget what is old')
    }
  }

  pruneNow()
  setInterval(pruneNow, PRUNE_EVERY).unref()

  const ica = createIcaRounds(deps, (failure) => app.log.info(failure, 'ICA was not in step'))
  const icaEvery = setInterval(
    () => void ica.tick().catch((failure: unknown) => app.log.error(failure, 'Could not look after ICA')),
    ICA_EVERY,
  ).unref()

  const stop = async () => {
    clearInterval(icaEvery)
    const renewed = deps.renewals.stop()
    setTimeout(() => app.server.closeAllConnections(), PATIENCE).unref()
    setTimeout(() => process.exit(0), LONGEST_STOP)
    await app.close()
    await renewed
    handle.close()
    process.exit(0)
  }

  process.on('SIGTERM', () => void stop())
  process.on('SIGINT', () => void stop())

  await app.listen({ port: config.port, host: '0.0.0.0' })

  if (android_app === null) app.log.info('This server carries no Android app')
  if (!hasAccounts(handle.db)) app.log.info(`Setup code: ${setupCode(handle.db)}`)
}
