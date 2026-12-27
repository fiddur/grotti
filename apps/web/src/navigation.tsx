import { useLocation } from 'preact-iso'
import { useState } from 'preact/hooks'

import type { ShownList } from './copy/shown.ts'
import type { Here } from './here.ts'
import type { AskedFor } from './household/switcher.tsx'
import type { IconName } from './icons.tsx'

import logo from './assets/logo-on-dark.svg'
import { HouseholdSwitcher, SwitcherDialog } from './household/switcher.tsx'
import { Icon } from './icons.tsx'
import { listGroups } from './lists/mine.ts'
import { NewListDialog } from './lists/new-list.tsx'

interface Place {
  path: string
  icon: IconName
  label: string
  count?: number
}

const placeOf =
  (icon: IconName) =>
  ({ list }: ShownList): Place => ({
    path: `/lists/${list.id}`,
    icon,
    label: list.name,
    count: list.left,
  })

export const Navigation = ({ here }: { here: Here }) => {
  const { path, route } = useLocation()
  const [asked_for, setAskedFor] = useState<AskedFor>()
  const [isMaking, setMaking] = useState(false)
  const { say, me, household, lists } = here
  const { of_household, only_mine, shared } = listGroups(lists, household?.id)
  const isHere = (place: Place) =>
    path === place.path || (place.path !== '/' && path.startsWith(`${place.path}/`))

  const link = (place: Place) => (
    <a key={place.path} href={place.path} aria-current={isHere(place) ? 'page' : undefined}>
      <span class="mark">
        <Icon name={place.icon} />
      </span>
      <span class="label">{place.label}</span>
      {place.count === undefined ? null : <span class="count">{place.count}</span>}
    </a>
  )

  const group = (title: string, places: Place[]) =>
    places.length === 0 ? null : (
      <div class="in-menu" role="group" aria-label={title}>
        <span class="group-name" aria-hidden="true">
          {title}
        </span>
        {places.map(link)}
      </div>
    )

  const home: Place[] = [
    ...(household === undefined ? [] : [{ path: '/pantry', icon: 'pantry' as const, label: say('pantry') }]),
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
        <div class="home">
          {link({ path: '/', icon: 'lists', label: say('lists') })}
          <div class="in-menu">
            {of_household.map(placeOf('lists')).map(link)}
            <button type="button" onClick={() => setMaking(true)}>
              <Icon name="plus" />
              {say('new_list')}
            </button>
          </div>
          {home.map(link)}
          {group(say('only_me'), only_mine.map(placeOf('lock')))}
          {group(say('shared_with_you'), shared.map(placeOf('lists')))}
        </div>
        <div class="own">{own.map(link)}</div>
      </nav>
      {asked_for === undefined ? null : (
        <SwitcherDialog here={here} asked_for={asked_for} onClose={() => setAskedFor(undefined)} />
      )}
      {isMaking ? (
        <NewListDialog
          here={here}
          onClose={() => setMaking(false)}
          onMade={(list_id) => {
            setMaking(false)
            route(`/lists/${list_id}`)
          }}
        />
      ) : null}
    </>
  )
}
