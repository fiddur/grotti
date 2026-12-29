import type { Say } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Live } from './copy/live.ts'

import { ask } from './api.ts'
import { unsentChangesIn } from './copy/copy.ts'
import { Confirm } from './dialog.tsx'
import { trips } from './lists/trips.ts'

export const useSignOut = ({ live, say, onOut }: { live: Live; say: Say; onOut: () => void }) => {
  const [isAsking, setAsking] = useState(false)
  const leave = async () => {
    await live.leave(() => ask('POST', '/api/auth/sign-out', {}))
    await live.clear()
    trips.forget()
    onOut()
  }
  const signOut = async () => {
    await live.takeNoted()
    if (unsentChangesIn(live.now().copy).length > 0) {
      await live.catchUp()
      if (unsentChangesIn(live.now().copy).length > 0) return setAsking(true)
    }

    return leave()
  }
  const question = isAsking ? (
    <Confirm
      title={say('sign_out_unsent')}
      text={say('sign_out_unsent_text')}
      action={say('sign_out')}
      say={say}
      onClose={() => setAsking(false)}
      act={leave}
    />
  ) : null

  return { signOut, question }
}
