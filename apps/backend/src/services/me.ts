import type { Me } from '@grotti/shared'

import { hasRight } from '@grotti/shared'

import type { Database } from '../db/client.ts'
import type { Viewer } from '../gateway/viewer.ts'

import { speaking } from './languages.ts'

export const getMe = (db: Database, { account, rights, connection }: Viewer): Me => {
  const isOwn = hasRight(rights, 'account:write')

  return {
    id: account.id,
    name: account.name,
    email: isOwn ? account.email : null,
    ...speaking(db, account),
    role: isOwn ? account.role : null,
    app: connection?.name ?? null,
    rights: [...rights],
  }
}
