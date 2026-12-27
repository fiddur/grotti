import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import { getMe } from '../services/me.ts'

export const me = {
  get_me: handle(operations.get_me, ({ viewer }) => getMe(viewer)),
}
