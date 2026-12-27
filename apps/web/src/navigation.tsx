import { useLocation } from 'preact-iso'
import { useState } from 'preact/hooks'

import type { Here } from './here.ts'
import type { AskedFor } from './household/switcher.tsx'
import type { IconName } from './icons.tsx'

import logo from './assets/logo-on-dark.svg'
import { HouseholdSwitcher, SwitcherDialog } from './household/switcher.tsx'
import { Icon } from './icons.tsx'

interface Place {
  path: string
  icon: IconName
  label: string
}

export const Navigation = ({ here }: { here: Here }) => {
  const { path } = useLocation()
  const [asked_for, setAskedFor] = useState<AskedFor>()
  const { say, me, household } = here
  const isHere = (place: Place) =>
    path === place.path || (place.path !== '/' && path.startsWith(`${place.path}/`))

  const link = (place: Place) => (
    <a key={place.path} href={place.path} aria-current={isHere(place) ? 'page' : undefined}>
      <span class="mark">
        <Icon name={place.icon} />
      </span>
      <span class="label">{place.label}</span>
    </a>
  )

  const home: Place[] = [
    { path: '/', icon: 'lists', label: say('lists') },
    { path: '/recipes', icon: 'recipes', label: say('recipes') },
    ...(household === undefined
      ? []
      : [{ path: '/household', icon: 'household' as const, label: say('household') }]),
  ]
  const own: Place[] = [
    ...(me.role === 'user' ? [] : [{ path: '/server', icon: 'server' as const, label: say('server') }]),
    { path: '/account', icon: 'account', label: me.name },
  ]

  return (
    <>
      <nav aria-label={say('main_menu')}>
        <a class="brand" href="/">
          <img src={logo} alt="Grotti" width="128" height="34" />
        </a>
        <HouseholdSwitcher here={here} onAsk={setAskedFor} />
        <div class="home">{home.map(link)}</div>
        <div class="own">{own.map(link)}</div>
      </nav>
      {asked_for === undefined ? null : (
        <SwitcherDialog here={here} asked_for={asked_for} onClose={() => setAskedFor(undefined)} />
      )}
    </>
  )
}
