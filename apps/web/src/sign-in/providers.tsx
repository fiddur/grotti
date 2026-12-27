import type { ProviderDoor, ProviderKey } from '@grotti/shared'

import type { Outer } from '../here.ts'
import type { Doing } from '../use.ts'

import { ask } from '../api.ts'
import { Button } from '../form.tsx'

export const goToProvider = async (key: ProviderKey, door: ProviderDoor): Promise<void> => {
  const { url } = await ask<{ url: string }>('POST', `/api/auth/${key}/start`, door)
  location.assign(url)
}

export const Providers = ({
  outer: { state, say },
  door,
  doing,
}: {
  outer: Outer
  door: () => ProviderDoor
  doing: Doing
}) => {
  const go = (key: ProviderKey) =>
    void doing.run(() => goToProvider(key, door()), {
      not_found: 'problem_invite_gone',
      not_allowed: 'problem_nobody_can_join',
      conflict: 'problem_provider_off',
      other_server_failed: 'service_failed',
    })
  if (!state.google && state.oidc === null) return null

  return (
    <div class="providers">
      {state.google ? (
        <Button busy={doing.busy} onClick={() => go('google')}>
          {say('continue_google')}
        </Button>
      ) : null}
      {state.oidc === null ? null : (
        <Button busy={doing.busy} onClick={() => go('oidc')}>
          {say('continue_with', { service: state.oidc })}
        </Button>
      )}
    </div>
  )
}
