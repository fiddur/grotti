import type { Say } from '@grotti/shared'

import { Icon } from './icons.tsx'

const isTablet = navigator.userAgent.includes('Linux') && navigator.maxTouchPoints > 1

export const isAndroid = navigator.userAgent.includes('Android') || isTablet

export const OpenApp = ({
  say,
  server,
  look = 'main',
}: {
  say: Say
  server: string
  look?: 'main' | 'plain'
}) => (
  <a class={`button ${look}`} href={`grotti://connect?address=${encodeURIComponent(server)}`}>
    <Icon name="phone" />
    {say('app_open')}
  </a>
)
