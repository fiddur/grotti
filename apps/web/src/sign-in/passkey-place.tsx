import type { ComponentChildren } from 'preact'

import { isNumber } from '@grotti/shared'

import type { Outer } from '../here.ts'

import { Problem } from '../form.tsx'

export const PasskeyPlace = ({
  outer: { state, say },
  children,
}: {
  outer: Outer
  children: ComponentChildren
}) => {
  const { address } = state
  const { origin, pathname, search, hash } = location
  if (address !== null && address !== origin) {
    return (
      <div class="stack">
        <Problem>{say('elsewhere')}</Problem>
        <a class="button main" href={`${address}${pathname}${search}${hash}`}>
          {say('open_address', { address })}
        </a>
      </div>
    )
  }
  if (isNumber(location.hostname)) return <Problem>{say('passkey_needs_name')}</Problem>
  if (!isSecureContext) return <Problem>{say('needs_https')}</Problem>

  return <>{children}</>
}
