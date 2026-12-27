import { and, asc, eq, isNull } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { account } from '../db/schema.ts'
import { hasAccounts } from './accounts.ts'
import { makeRecoveryCode } from './links.ts'
import { settingsOf } from './settings.ts'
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
  ].join('\n')
}
