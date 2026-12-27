import type { AndroidApp } from '@grotti/shared'

import type { Config } from './config.ts'
import type { Database } from './db/client.ts'

export interface Deps {
  db: Database
  config: Config
  android_app: AndroidApp | null
  now: () => Date
}
