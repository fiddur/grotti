import { and, asc, eq, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { AccountRow } from './accounts.ts'

import { account } from '../db/schema.ts'
import { hasAccounts } from './accounts.ts'
import { makeRecoveryCode, spendCode } from './links.ts'
import { saveSettings, settingsOf } from './settings.ts'
import { setupCode } from './setup.ts'

export const newSetupCode = (db: Database, name: string | undefined, now: Date): string => {
  if (!hasAccounts(db)) return `Setup code: ${setupCode(db)}`

  const superadmins = db
    .select()
    .from(account)
    .where(and(eq(account.role, 'superadmin'), isNull(account.paused_at)))
    .orderBy(asc(account.created_at))
    .all()
  const wanted = superadmins.filter((one) => name === undefined || one.name === name)
  const [only, ...others] = wanted
  if (only === undefined || others.length > 0) {
    const names = superadmins.map((one) => `"${one.name}"`).join(', ')
    throw new Error(`Say which superadmin the code is for: ${names}`)
  }

  const { address } = settingsOf(db)

  return [
    `Setup code: ${makeRecoveryCode(db, only.id, now)}`,
    `It signs in ${only.name} once, within an hour, at ${address ?? ''}/setup`,
    'If the server has a new address, open /setup there instead, with https, and it moves to that address',
  ].join('\n')
}

export const recover = (
  db: Database,
  { code, moved_to }: { code: string; moved_to: string | undefined },
  now: Date,
): AccountRow | undefined =>
  db.transaction(
    () => {
      const found = spendCode(db, code, now)
      if (found?.role === 'superadmin' && moved_to !== undefined) saveSettings(db, { address: moved_to })

      return found
    },
    { behavior: 'immediate' },
  )
