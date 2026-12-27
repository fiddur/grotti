import type { SignedInCall } from '../gateway/handler.ts'
import type { Doing } from '../services/sight.ts'

import { authorOf } from '../services/authors.ts'

export const doingOf = (call: SignedInCall): Doing => ({
  by: authorOf(call.deps.db, call).id,
  at: call.made.at,
})
