import type { Me } from '@grotti/shared'

import { hasRight } from '@grotti/shared'

import type { Viewer } from '../gateway/viewer.ts'

export const getMe = ({ account, rights, connection }: Viewer): Me => {
  const isOwn = hasRight(rights, 'account:write')

  return {
    id: account.id,
    name: account.name,
    email: isOwn ? account.email : null,
    lang: account.lang,
    role: isOwn ? account.role : null,
    app: connection?.name ?? null,
    rights: [...rights],
  }
}
