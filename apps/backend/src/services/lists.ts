import type { Change, Written } from '@grotti/shared'

import type { SignedInCall } from '../gateway/handler.ts'
import type { SeenList } from './access.ts'

import { listSeen } from './access.ts'
import { writtenOf } from './changes.ts'

export const changingList = (
  call: SignedInCall,
  list_id: string,
  change: (seen: SeenList) => Change[],
): Written => writtenOf(call.deps.db, change(listSeen(call.deps.db, call.viewer, list_id)))
