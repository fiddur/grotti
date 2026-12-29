import type { Thing } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { hasId, nameKey, namesBeside } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { InPantry, PutIn } from './by-place.tsx'
import type { Sorting } from './sorting.ts'
import type { ToList } from './to-list.ts'

import { Button, TextField } from '../form.tsx'
import { WithoutHousehold } from '../household/without.tsx'
import { Icon } from '../icons.tsx'
import { useKeptHere } from '../kept-here.ts'
import { isNamed } from '../lists/suggestions.ts'
import { keptBetween } from '../lists/words.ts'
import { Page } from '../page.tsx'
import { Segmented } from '../segmented.tsx'
import { useWindow } from '../use-window.ts'
import { AddDialog } from './add.tsx'
import { ByPlace, PlaceCard } from './by-place.tsx'
import { ThingTable } from './by-thing.tsx'
import { EmptyPantry } from './empty.tsx'
import { PantryNotHere } from './not-here.tsx'
import { byWhere, isInRoom, roomsOf } from './sorting.ts'
import { spotsNamed } from './spotted.ts'
import { useToList } from './to-list.ts'
import { onListsOf, pantryOf } from './words.ts'

const NeedsALook = ({ here, kept }: { here: Here; kept: readonly Thing[] }) => {
  if (kept.length === 0) return null

  return (
    <section class="things kept" aria-label={here.say('needs_a_look')}>
      <header>
        <h2>{here.say('needs_a_look')}</h2>
      </header>
      <ul>
        {kept.map((thing) => (
          <li key={thing.id} data-still={`kept ${thing.id}`}>
            <a class="thing" href={`/pantry/things/${thing.id}`}>
              <span class="grow">
                <strong>{thing.name}</strong>
                <span class="sub">{thing.kept === null ? null : keptBetween(here, thing.kept)}</span>
              </span>
              <Icon name="next" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

const isCalled = (thing: Thing, wanted: string): boolean =>
  [thing.name, ...namesBeside(thing), thing.note].some((one) => isNamed(one, wanted))

const Found = ({
  wanted,
  to,
  onAdd,
  onPutIn,
  ...all
}: InPantry & { wanted: string; to: ToList; onAdd: () => void; onPutIn: (where: PutIn) => void }) => {
  const { here, pantry } = all
  const things = pantry.things.filter((thing) => isCalled(thing, wanted))
  const places = pantry.places.filter(({ name, room }) => isNamed(name, wanted) || isNamed(room, wanted))
  const inside = spotsNamed(pantry, wanted).filter(
    ({ place_id }) => !places.some(({ id }) => id === place_id),
  )
  const remember = () =>
    history.replaceState(history.state, '', `/pantry?q=${encodeURIComponent(wanted.trim())}`)

  return (
    <>
      {things.length === 0 ? null : <ThingTable {...all} things={things} to={to} onOpen={remember} />}
      {places.length + inside.length === 0 ? null : (
        <div class="places">
          {places.map(({ id }) => (
            <PlaceCard key={id} {...all} place_id={id} onPutIn={onPutIn} />
          ))}
          {inside.map(({ place_id, spots }) => (
            <PlaceCard key={place_id} {...all} place_id={place_id} only={spots} onPutIn={onPutIn} />
          ))}
        </div>
      )}
      {things.length + places.length + inside.length > 0 ? null : (
        <div class="stack" data-still="nothing called that">
          <p>{here.say('nothing_called', { name: wanted.trim() })}</p>
          <div class="buttons">
            <Button icon="plus" onClick={onAdd}>
              {here.say('add_named', { name: wanted.trim() })}
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

const VIEW = 'grotti_pantry_view'

const useNarrow = () => useWindow('(max-width: 1000px)')

const isKnownAtHome = ({ stock, always_at_home }: Thing): boolean => stock.length > 0 || always_at_home

const Rooms = ({
  here: { say },
  rooms,
  room,
  onRoom,
}: {
  here: Here
  rooms: readonly string[]
  room: string | undefined
  onRoom: (room: string | undefined) => void
}) => {
  const all = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const chosen = all.current?.querySelector('[aria-pressed="true"]')?.getBoundingClientRect()
    const shown = all.current?.getBoundingClientRect()
    if (chosen !== undefined && shown !== undefined && chosen.right > shown.right) {
      all.current?.scrollBy(Math.min(chosen.right - shown.right, chosen.left - shown.left), 0)
    }
  }, [])

  return (
    <div class="choose-chips" role="group" aria-label={say('room')} ref={all}>
      {[undefined, ...rooms].map((one) => (
        <button
          key={one ?? 'all'}
          type="button"
          data-still={one === undefined ? 'every room' : `room ${one}`}
          aria-pressed={one === room}
          onClick={() => onRoom(one)}
        >
          {one === undefined ? say('every_room') : one === '' ? say('no_room') : one}
        </button>
      ))}
    </div>
  )
}

const Finding = ({
  here,
  wanted,
  onWanted,
  views,
  rooms,
  room,
  onRoom,
}: Parameters<typeof Rooms>[0] & {
  wanted: string
  onWanted: (wanted: string) => void
  views: ComponentChildren
}) => (
  <div class="find-in-pantry">
    <search class="where-is-it">
      <TextField
        label={here.say('where_is_it')}
        type="search"
        value={wanted}
        onValue={onWanted}
        placeholder={here.say(useNarrow() ? 'where_is_it' : 'search_pantry')}
        autocomplete="off"
      />
    </search>
    <div class="what-to-show">
      {views}
      {rooms.length < 2 ? null : <Rooms here={here} rooms={rooms} room={room} onRoom={onRoom} />}
    </div>
  </div>
)

const Things = ({ to, room, ...all }: InPantry & { to: ToList; room: string | undefined }) => {
  const { pantry } = all
  const [[chosen], keep] = useKeptHere('grotti_pantry_sorting')
  const sorting: Sorting =
    chosen === 'name' || chosen === 'where' ? chosen : room === undefined ? 'name' : 'where'
  const things = useMemo(() => {
    const known = pantry.things.filter(
      (thing) => isKnownAtHome(thing) && (room === undefined || isInRoom(thing, pantry, room)),
    )

    return sorting === 'where' ? byWhere(known, pantry, room) : known
  }, [pantry, room, sorting])

  return (
    <ThingTable
      {...all}
      sorted_as={`${all.sorted_as} ${sorting} ${room ?? '*'}`}
      things={things}
      to={to}
      sorts={{ sorting, onSort: (one) => keep([one]) }}
    />
  )
}

const Filled = ({ here, pantry }: { here: Here; pantry: ShownPantry }) => {
  const { say } = here
  const { query, route } = useLocation()
  const [wanted, setWanted] = useState(query['q'] ?? '')
  const [view, setView] = useState(localStorage.getItem(VIEW) === 'thing' ? 'thing' : 'place')
  const [adding, setAdding] = useState<{ name: string; where?: PutIn }>()
  const [[kept_room], keepRoom] = useKeptHere(`grotti_pantry_room_${pantry.household_id}`)
  const rooms = roomsOf(pantry)
  const room = rooms.length > 1 ? rooms.find((one) => one === kept_room) : undefined
  const to = useToList(here, pantry.household_id)
  const lists = useMemo(() => onListsOf(here, pantry), [here.lists, pantry])
  const isSearching = nameKey(wanted) !== ''
  const [times_added, setTimesAdded] = useState(0)
  const all = { here, pantry, lists, sorted_as: `${times_added} ${nameKey(wanted)}` }
  const kept = pantry.things.filter((thing) => thing.kept !== null)
  const [first_kept] = useState(() => kept.map(({ id }) => id))
  const isFirst = (thing: Thing) => first_kept.some((id) => hasId(thing, id))
  const isNarrow = useNarrow()
  const views = (
    <Segmented
      label={say('how_to_show')}
      value={view}
      options={[
        { value: 'place', label: say('by_place') },
        { value: 'thing', label: say('by_thing') },
      ]}
      onValue={(chosen) => {
        localStorage.setItem(VIEW, chosen)
        setView(chosen)
        setWanted('')
      }}
    />
  )

  return (
    <Page
      title={say('pantry')}
      actions={
        <>
          {isNarrow ? null : views}
          <Button label={say('count_place')} onClick={() => route('/pantry/count')}>
            {say(isNarrow ? 'count_short' : 'count_place')}
          </Button>
          <Button icon="plus" label={say('add_to_pantry')} onClick={() => setAdding({ name: '' })}>
            {say(isNarrow ? 'add' : 'add_to_pantry')}
          </Button>
        </>
      }
    >
      <Finding
        here={here}
        wanted={wanted}
        onWanted={setWanted}
        views={isNarrow && !isSearching ? views : null}
        rooms={isSearching ? [] : rooms}
        room={room}
        onRoom={(one) => keepRoom(one === undefined ? [] : [one])}
      />
      {isSearching ? (
        <Found
          {...all}
          wanted={wanted}
          to={to}
          onAdd={() => setAdding({ name: wanted.trim() })}
          onPutIn={(where) => setAdding({ name: '', where })}
        />
      ) : (
        <>
          <NeedsALook here={here} kept={kept.filter(isFirst)} />
          {view === 'thing' ? (
            <Things {...all} to={to} room={room} />
          ) : (
            <ByPlace {...all} room={room} onPutIn={(where) => setAdding({ name: '', where })} />
          )}
          <NeedsALook here={here} kept={kept.filter((thing) => !isFirst(thing))} />
        </>
      )}
      {adding === undefined ? null : (
        <AddDialog
          here={here}
          pantry={pantry}
          {...adding}
          onAdded={() => setTimesAdded((times) => times + 1)}
          onClose={() => setAdding(undefined)}
        />
      )}
    </Page>
  )
}

export const PantryPage = ({ here }: { here: Here }) => {
  const { say, household } = here
  if (household === undefined) return <WithoutHousehold here={here} title={say('pantry')} />
  const pantry = pantryOf(here, household.id)
  if (pantry === undefined) return <PantryNotHere here={here} title={say('pantry')} />

  return pantry.things.some(isKnownAtHome) ? (
    <Filled key={pantry.household_id} here={here} pantry={pantry} />
  ) : (
    <EmptyPantry key={pantry.household_id} here={here} pantry={pantry} />
  )
}
