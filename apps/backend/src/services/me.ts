import type { Me } from '@grotti/shared'

import type { Viewer } from '../gateway/viewer.ts'

export const getMe = ({ account, rights, connection }: Viewer): Me => ({
  id: account.id,
  name: account.name,
  email: account.email,
  lang: account.lang,
  role: account.role,
  app: connection?.name ?? null,
  rights: [...rights],
})
