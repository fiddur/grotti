import type { z } from 'zod'

import { LangChoiceSchema, ServerSettingsSchema } from '@grotti/shared/schemas'
import { eq, inArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { MailServer } from './mail.ts'

import { setting } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { seal, unseal } from './secrets.ts'

const SavedSchema = ServerSettingsSchema.omit({
  phones: true,
  google_secret_saved: true,
  oidc_secret_saved: true,
  email_password_saved: true,
}).extend({ default_lang: LangChoiceSchema.catch('auto') })

export type Settings = z.output<typeof SavedSchema>

const defaults: Settings = {
  name: 'Grotti',
  address: null,
  run_by: '',
  contact_email: '',
  default_lang: 'auto',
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

const USUAL_MAIL_PORT = 587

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

export const saveSecret = ({ db, key }: Pick<Deps, 'db' | 'key'>, name: SecretName, secret: string): void =>
  putSetting(db, name, seal(key, name, secret))

export const forgetSecret = (db: Database, name: SecretName): void => {
  db.delete(setting).where(eq(setting.key, name)).run()
}

export const secretOf = ({ db, key }: Pick<Deps, 'db' | 'key'>, name: SecretName): string | undefined => {
  const sealed = rawSetting(db, name)

  return sealed === undefined ? undefined : unseal(key, name, sealed)
}

export const linkTo = (db: Database, path: string, token: string): string => {
  const { address } = settingsOf(db)
  if (address === null) throw refused('conflict', 'The server does not know its own address yet')

  return `${address}${path}#${token}`
}

export const mailServerOf = (deps: Pick<Deps, 'db' | 'key'>): MailServer | undefined => {
  const { email_on, email_server, email_port, email_user, email_sender } = settingsOf(deps.db)
  if (!email_on || email_server === null || email_sender === null) return undefined

  return {
    host: email_server,
    port: email_port ?? USUAL_MAIL_PORT,
    user: email_user,
    password: secretOf(deps, 'email_password') ?? null,
    sender: email_sender,
  }
}
