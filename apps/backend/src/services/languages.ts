import type { Me } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { AccountRow } from './accounts.ts'

import { settingsOf } from './settings.ts'

export type Speaks = Pick<AccountRow, 'lang' | 'own_lang'>

export const speaking = (
  db: Database,
  { lang, own_lang }: Speaks,
): Required<Pick<Me, 'lang' | 'lang_from'>> => {
  if (own_lang !== null) return { lang: own_lang, lang_from: 'person' }
  const { default_lang } = settingsOf(db)

  return default_lang === 'auto' ? { lang, lang_from: 'device' } : { lang: default_lang, lang_from: 'server' }
}

export const langOf = (db: Database, account: Speaks): Me['lang'] => speaking(db, account).lang
