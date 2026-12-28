import type { Entered, NewLang } from '@grotti/shared'

import type { Database } from '../db/client.ts'

import { refused } from '../refusal.ts'
import { hasAccounts, openAccount } from './accounts.ts'
import { authorOfAccount } from './authors.ts'
import { acceptInvite, workingInvite } from './invites.ts'
import { saveSettings, settingsOf } from './settings.ts'
import { forgetSetupCode, isSetupCode } from './setup.ts'

export type Door =
  | { for: 'setup'; code: string; address: string }
  | { for: 'join'; token_hash: string }
  | { for: 'sign_up' }

export const checkDoor = (db: Database, door: Door, now: Date): void => {
  if (door.for === 'setup') {
    if (hasAccounts(db)) throw refused('conflict', 'The server has been set up already')
    if (!isSetupCode(db, door.code)) throw refused('not_allowed', 'That is not the setup code')

    return
  }

  const { who_can_join } = settingsOf(db)
  if (!hasAccounts(db)) throw refused('conflict', 'The server has not been set up yet')
  if (door.for === 'join') workingInvite(db, door.token_hash, now)
  if (who_can_join === 'nobody' || (door.for === 'sign_up' && who_can_join !== 'anyone')) {
    throw refused('not_allowed', 'The server takes no new people this way')
  }
}

const nowhere: Entered = { household_id: null, list_id: null }

export const enterThrough = (
  db: Database,
  door: Door,
  person: NewLang & { id: string; name: string; email?: string | null },
  now: Date,
): Entered => {
  checkDoor(db, door, now)
  const at = now.toISOString()
  const account_id = openAccount(db, { ...person, role: door.for === 'setup' ? 'superadmin' : 'user' }, at)
  if (door.for === 'setup') {
    saveSettings(db, { address: door.address })
    forgetSetupCode(db)
  }
  if (door.for !== 'join') return nowhere

  const { token_hash } = door
  const by = authorOfAccount(db, person).id
  const { household_id, list_id } = acceptInvite(db, { token_hash, account_id, is_new: true }, now, {
    by,
    at,
  })

  return { household_id, list_id }
}
