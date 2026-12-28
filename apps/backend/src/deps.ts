import type { Config } from './config.ts'
import type { Database } from './db/client.ts'
import type { CarriedApp } from './services/android-app.ts'
import type { Attempts } from './services/attempts.ts'
import type { Live } from './services/live.ts'
import type { SendMail } from './services/mail.ts'
import type { AskOutside } from './services/outgoing.ts'
import type { Renewals } from './services/renewals.ts'

export interface Deps {
  db: Database
  config: Config
  android_app: CarriedApp | null
  now: () => Date
  key: Buffer
  attempts: Attempts
  live: Live
  renewals: Renewals
  fetch: typeof fetch
  send_mail: SendMail
  ask_outside: AskOutside
}
