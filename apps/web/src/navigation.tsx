import type { Say } from '@grotti/shared'

import { useLocation } from 'preact-iso'

import type { Place } from './places.ts'

import logo from './assets/logo-on-dark.svg'
import { Icon } from './icons.tsx'
import { home, own } from './places.ts'

export const Navigation = ({ say }: { say: Say }) => {
  const { path } = useLocation()

  const link = (place: Place) => (
    <a key={place.path} href={place.path} aria-current={path === place.path ? 'page' : undefined}>
      <span class="mark">
        <Icon name={place.name} />
      </span>
      <span class="label">{say(place.name)}</span>
    </a>
  )

  return (
    <nav aria-label={say('main_menu')}>
      <a class="brand" href="/">
        <img src={logo} alt="Grotti" width="128" height="34" />
      </a>
      <div class="home">{home.map(link)}</div>
      <div class="own">{own.map(link)}</div>
    </nav>
  )
}
