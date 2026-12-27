import type { NotBuilt, OperationName } from '@grotti/shared/operations'

import type { Handler } from '../gateway/handler.ts'

import { apps } from './apps.ts'
import { me } from './me.ts'
import { versions } from './versions.ts'

export const handlers: Record<Exclude<OperationName, NotBuilt>, Handler> = { ...apps, ...me, ...versions }
