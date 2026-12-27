import type { Say } from '@grotti/shared'

import { Icon } from './icons.tsx'

export const isAndroid = /android/i.test(navigator.userAgent)

export const OpenApp = ({ say, look = 'main' }: { say: Say; look?: 'main' | 'plain' }) => (
  <a class={`button ${look}`} href={`grotti://connect?address=${encodeURIComponent(location.origin)}`}>
    <Icon name="phone" />
    {say('app_open')}
  </a>
)
