import type { NotBuilt, OperationName } from '@grotti/shared/operations'

import type { Handler } from '../gateway/handler.ts'

import { households } from './households.ts'
import { invites } from './invites.ts'
import { me } from './me.ts'
import { server } from './server.ts'
import { versions } from './versions.ts'

export const handlers: Record<Exclude<OperationName, NotBuilt>, Handler> = {
  ...me,
  ...households,
  ...invites,
  ...server,
  ...versions,
}
