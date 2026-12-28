import path from 'node:path'

import { createDb } from '../apps/backend/src/db/client.ts'
import { runMigrations } from '../apps/backend/src/db/migrate.ts'
import { account } from '../apps/backend/src/db/schema.ts'
import { SESSION_COOKIE } from '../apps/backend/src/gateway/request.ts'
import { saveSettings } from '../apps/backend/src/services/settings.ts'
import { seedEkbacken } from '../apps/backend/src/testing/ekbacken.ts'

const folder = process.argv.at(2)
if (folder === undefined) throw new Error('Say which folder the data goes in: pnpm seed <folder>')

const data_dir = path.resolve(process.env.INIT_CWD ?? '.', folder)
const handle = createDb(path.join(data_dir, 'grotti.sqlite'))
runMigrations(handle)
if (handle.db.select().from(account).get() !== undefined) {
  throw new Error(`There are accounts in ${data_dir} already, so nothing was changed`)
}

const { people, invitation } = seedEkbacken({ db: handle.db, now: () => new Date() })
const address = process.env.ADDRESS ?? 'http://localhost:3000'
const byggvir = process.env['BYGGVIR']
saveSettings(handle.db, { address, byggvir_addresses: byggvir === undefined ? [] : [byggvir] })
handle.close()

process.stdout.write(
  [
    `Ekbacken is in ${data_dir}. Sign in as someone with their cookie:`,
    ...Object.entries(people).map(([name, { token }]) => `${name.padEnd(5)} ${SESSION_COOKIE}=${token}`),
    `Ida’s invitation to Nyårsmiddag: ${address}/join#${invitation}`,
    '',
  ].join('\n'),
)
