import type { z } from 'zod'

import { ServerSettingsSchema } from '@grotti/shared/schemas'
import { eq, inArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { setting } from '../db/schema.ts'

const SavedSchema = ServerSettingsSchema.omit({
  phones: true,
  google_secret_saved: true,
  oidc_secret_saved: true,
  email_password_saved: true,
})

export type Settings = z.output<typeof SavedSchema>

const defaults: Settings = {
  name: 'Grotti',
  address: null,
  who_can_join: 'invited',
  byggvir_on: true,
  byggvir_any_address: true,
  byggvir_addresses: [],
  ica_on: false,
  google_on: false,
  google_client_id: null,
  oidc_on: false,
  oidc_name: null,
  oidc_address: null,
  oidc_client_id: null,
  email_on: false,
  email_server: null,
  email_port: null,
  email_user: null,
  email_sender: null,
  mcp_on: true,
  keys_on: true,
  apps_on: true,
  offers_android_app: true,
}

export const secretNames = ['google_client_secret', 'oidc_client_secret', 'email_password'] as const

export type SecretName = (typeof secretNames)[number]

const names = Object.keys(defaults)

export const settingsOf = (db: Database): Settings => {
  const rows = db.select().from(setting).where(inArray(setting.key, names)).all()

  return SavedSchema.parse({
    ...defaults,
    ...Object.fromEntries(rows.map(({ key, value }): [string, unknown] => [key, JSON.parse(value)])),
  })
}

export const putSetting = (db: Database, key: string, value: string): void => {
  db.insert(setting).values({ key, value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run()
}

export const saveSettings = (db: Database, changed: Partial<Settings>): void => {
  for (const [key, value] of Object.entries(changed)) {
    if (value !== undefined) putSetting(db, key, JSON.stringify(value))
  }
}

export const rawSetting = (db: Database, key: string): string | undefined =>
  db.select().from(setting).where(eq(setting.key, key)).get()?.value
