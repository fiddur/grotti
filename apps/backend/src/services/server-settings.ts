import type { ServerSettings } from '@grotti/shared'
import type { ReadInputOf } from '@grotti/shared/operations'

import { sayIn } from '@grotti/shared'
import { asc, desc, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { Viewer } from '../gateway/viewer.ts'
import type { SecretName, Settings } from './settings.ts'

import { account, connection } from '../db/schema.ts'
import { isOlder } from '../gateway/versions.ts'
import { refused } from '../refusal.ts'
import { oldestApp } from '../version.ts'
import { mustHave } from './access.ts'
import { markLinks } from './ica-links.ts'
import { langOf } from './languages.ts'
import {
  forgetSecret,
  mailServerOf,
  saveSecret,
  saveSettings,
  secretNames,
  secretOf,
  settingsOf,
} from './settings.ts'
import { mustBeSuperadmin } from './users.ts'
import { canSignIn } from './ways.ts'

type Kept = Pick<Deps, 'db' | 'key'>

const phonesOf = (db: Database): ServerSettings['phones'] =>
  db
    .select({
      name: account.name,
      app_version: connection.app_version,
      last_used_at: connection.last_used_at,
    })
    .from(connection)
    .innerJoin(account, eq(account.id, connection.account_id))
    .where(eq(connection.kind, 'phone'))
    .orderBy(desc(connection.last_used_at), asc(account.name))
    .all()
    .map((phone) => ({
      ...phone,
      can_sync: phone.app_version === null || !isOlder(phone.app_version, oldestApp),
    }))

const savedSecrets = (deps: Kept) => ({
  google_secret_saved: secretOf(deps, 'google_client_secret') !== undefined,
  oidc_secret_saved: secretOf(deps, 'oidc_client_secret') !== undefined,
  email_password_saved: secretOf(deps, 'email_password') !== undefined,
})

const described = (deps: Kept): ServerSettings => ({
  ...settingsOf(deps.db),
  ...savedSecrets(deps),
  phones: phonesOf(deps.db),
})

export const getServerSettings = (deps: Kept, viewer: Viewer): ServerSettings => {
  mustBeSuperadmin(viewer)

  return described(deps)
}

export const originIn = (address: string): string => {
  const url = URL.canParse(address) ? new URL(address) : undefined
  if (
    url === undefined ||
    !/^https?:$/.test(url.protocol) ||
    url.username !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw refused(
      'bad_request',
      'Give the address as https://grotti.example.org, with nothing after the name of the server',
    )
  }

  return url.origin
}

const emptied = <Value>(value: Value | ''): Value | null | undefined => (value === '' ? null : value)

const byggvirIn = (address: string): string => originIn(new URL(address).origin)

const changedFrom = ({
  address,
  google_client_id,
  oidc_name,
  oidc_client_id,
  email_server,
  email_user,
  email_sender,
  byggvir_addresses,
  ...others
}: ReadInputOf<'update_server_settings'>): Partial<Settings> => ({
  ...others,
  address: address === undefined ? undefined : originIn(address),
  byggvir_addresses: byggvir_addresses && [...new Set(byggvir_addresses.map(byggvirIn))],
  google_client_id: emptied(google_client_id),
  oidc_name: emptied(oidc_name),
  oidc_client_id: emptied(oidc_client_id),
  email_server: emptied(email_server),
  email_user: emptied(email_user),
  email_sender: emptied(email_sender),
})

const mustBeComplete = (deps: Kept): void => {
  const settings = settingsOf(deps.db)
  const { google_secret_saved, oidc_secret_saved } = savedSecrets(deps)
  if (settings.google_on && (settings.google_client_id === null || !google_secret_saved)) {
    throw refused('conflict', 'Google needs a client ID and a client secret')
  }
  if (
    settings.oidc_on &&
    (settings.oidc_name === null ||
      settings.oidc_address === null ||
      settings.oidc_client_id === null ||
      !oidc_secret_saved)
  ) {
    throw refused('conflict', 'The own service needs a name, an address, a client ID and a client secret')
  }
  if (settings.email_on && (settings.email_server === null || settings.email_sender === null)) {
    throw refused('conflict', 'Email needs a mail server and a sender')
  }
}

export type Secrets = Partial<Record<SecretName, string>>

const forgetMovedSecrets = (db: Database, before: Settings, after: Settings): void => {
  if (before.email_server !== after.email_server) forgetSecret(db, 'email_password')
  if (before.oidc_address !== after.oidc_address) forgetSecret(db, 'oidc_client_secret')
}

const saveSecrets = (deps: Kept, viewer: Viewer, secrets: Secrets): void => {
  for (const name of secretNames) {
    const secret = secrets[name]
    if (secret === undefined) continue
    if (viewer.connection !== null) throw refused('not_allowed', 'Secrets are set in the browser')
    saveSecret(deps, name, secret)
  }
}

const open_to_apps: readonly string[] = [
  'name',
  'default_lang',
  'byggvir_on',
  'byggvir_any_address',
  'byggvir_addresses',
  'ica_on',
  'mcp_on',
  'keys_on',
  'apps_on',
  'offers_android_app',
]

const hostOf = ({ address }: Settings): string | null => (address === null ? null : new URL(address).hostname)

export const updateServerSettings = (
  deps: Kept & Pick<Deps, 'now'>,
  viewer: Viewer,
  input: ReadInputOf<'update_server_settings'>,
  secrets: Secrets = {},
): ServerSettings => {
  mustBeSuperadmin(viewer)
  if (Object.keys(input).some((key) => !open_to_apps.includes(key))) mustHave(viewer, 'account:write')
  const { db } = deps
  const { id } = viewer.account
  const before = settingsOf(db)
  const could = canSignIn(db, before, id)
  saveSettings(db, changedFrom(input))
  const after = settingsOf(db)
  forgetMovedSecrets(db, before, after)
  saveSecrets(deps, viewer, secrets)
  mustBeComplete(deps)
  if (before.ica_on && !after.ica_on) {
    markLinks(db, { from: 'in_step', state: 'waiting' }, { by: null, at: deps.now().toISOString() })
  }

  if (could && hostOf(before) === hostOf(after) && !canSignIn(db, after, id)) {
    throw refused(
      'conflict',
      'You could not sign in yourself after this change. Add another way to sign in to your account first',
    )
  }

  return described(deps)
}

export const sendTestEmail = async (
  deps: Deps,
  viewer: Viewer,
  { to = viewer.account.email ?? undefined }: ReadInputOf<'send_test_email'>,
): Promise<{ done: true }> => {
  mustBeSuperadmin(viewer)
  const server = mailServerOf(deps)
  if (server === undefined) throw refused('conflict', 'Email is not turned on')
  if (to === undefined) throw refused('bad_request', 'Give an address to send to')

  const say = sayIn(langOf(deps.db, viewer.account))
  const values = { server: settingsOf(deps.db).name }
  await deps
    .send_mail(server, { to, subject: say('mail_test_subject', values), text: say('mail_test', values) })
    .catch((failure: unknown) => {
      throw refused(
        'other_server_failed',
        failure instanceof Error ? failure.message : 'The mail server did not take the email',
      )
    })

  return { done: true }
}
