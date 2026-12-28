import type { NotBuilt, OperationName } from '@grotti/shared/operations'

import type { Handler } from '../gateway/handler.ts'

import { apps } from './apps.ts'
import { households } from './households.ts'
import { ica } from './ica.ts'
import { invites } from './invites.ts'
import { items } from './items.ts'
import { lists } from './lists.ts'
import { me } from './me.ts'
import { pantry } from './pantry.ts'
import { recipes } from './recipes.ts'
import { server } from './server.ts'
import { versions } from './versions.ts'

export const handlers: Record<Exclude<OperationName, NotBuilt>, Handler> = {
  ...apps,
  ...me,
  ...households,
  ...invites,
  ...pantry,
  ...lists,
  ...items,
  ...recipes,
  ...ica,
  ...server,
  ...versions,
}
