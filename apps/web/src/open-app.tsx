import type { Say } from '@grotti/shared'

import { Icon } from './icons.tsx'

const isTablet = navigator.userAgent.includes('Linux') && navigator.maxTouchPoints > 1

export const isAndroid = navigator.userAgent.includes('Android') || isTablet

export const isIos =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

export const OpenApp = ({
  say,
  server,
  look = 'main',
  byggvir,
}: {
  say: Say
  server: string
  look?: 'main' | 'plain'
  byggvir?: URLSearchParams
}) => (
  <a
    class={`button ${look}`}
    href={`grotti://${byggvir === undefined ? 'connect' : 'byggvir'}?${new URLSearchParams([['address', server], ...(byggvir ?? [])])}`}
  >
    <Icon name="phone" />
    {say(byggvir === undefined ? 'app_open' : 'app_back')}
  </a>
)
