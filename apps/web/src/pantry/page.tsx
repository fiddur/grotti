import type { Stock, Thing } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useMemo, useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { OnList } from './words.ts'

import { Button, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { isNamed } from '../lists/suggestions.ts'
import { amountIn, isCutOff, keptBetween } from '../lists/words.ts'
import { Page } from '../page.tsx'
import { NotFound } from '../pages/not-found.tsx'
import { Segmented } from '../segmented.tsx'
import { AddDialog } from './add.tsx'
import { EmptyPantry } from './empty.tsx'
import {
  howMany,
  howMuch,
  inTotal,
  isAtHome,
  onListsOf,
  pantryOf,
  placeName,
  stockHere,
  whereAll,
} from './words.ts'

interface InPantry {
  here: Here
  pantry: ShownPantry
  lists: ReadonlyMap<string, OnList[]>
}

const listNames = (on_lists: readonly OnList[] | undefined): string =>
  [...new Set((on_lists ?? []).map(({ list }) => list.name))].join(', ')

const About = ({
  here,
  pantry,
  lists,
  thing,
  place_id,
}: InPantry & { thing: Thing; place_id: string | null }) => {
  const { say } = here
  if (thing.kept !== null) return <span class="sub">{keptBetween(here, thing.kept)}</span>
  if (pantry.unsent.has(thing.id) && isCutOff(here)) {
    return (
      <span class="sub">
        <Icon name="clock" />
        {say('not_sent_yet')}
      </span>
    )
  }
  const others = stockHere(thing, pantry).filter((stock) => stock.place_id !== place_id)
  if (others.length > 0) {
    const places = others.map((stock) => placeName(pantry, stock.place_id, say)).join(', ')

    return <span class="sub">{say('also_in', { places })}</span>
  }
  const names = listNames(lists.get(thing.id))
  if (names !== '') return <span class="sub">{say('on_lists', { lists: names })}</span>
  const comment = thing.comments.at(-1)

  return comment === undefined ? null : (
    <span class="sub">
      <Icon name="comment" />
      <span class="one-line">
        {comment.by.name}: {comment.text}
      </span>
    </span>
  )
}

const Amount = ({
  here,
  household_id,
  stock,
}: {
  here: Here
  household_id: string
  stock: Pick<Stock, 'level' | 'amounts'>
}) => (
  <span class={stock.amounts.length > 0 ? 'how-much' : 'how-much soft'}>
    {howMuch(here, household_id, stock)}
  </span>
)

const PlaceCard = ({ place_id, ...all }: InPantry & { place_id: string | null }) => {
  const { here, pantry } = all
  const { say } = here
  const there = pantry.things.flatMap((thing) =>
    thing.stock
      .filter((stock) => stock.place_id === place_id && isAtHome(stock))
      .map((stock) => ({ thing, stock })),
  )

  return (
    <section class="card in-place">
      <header>
        <h3>{placeName(pantry, place_id, say)}</h3>
        <small>{howMany(there.length, say)}</small>
      </header>
      {there.length === 0 ? null : (
        <ul class="rows">
          {there.map(({ thing, stock }) => (
            <li key={thing.id}>
              <a class="row" href={`/pantry/things/${thing.id}`}>
                <span class="grow">
                  <strong>{thing.name}</strong>
                  <About {...all} thing={thing} place_id={place_id} />
                </span>
                <Amount here={here} household_id={pantry.household_id} stock={stock} />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const ByPlace = (all: InPantry) => {
  const { here, pantry } = all
  const { places, things } = pantry
  const rooms = [...new Set(places.map(({ room }) => room))]
  const hasLoose = things.some(({ stock }) => stock.some((one) => one.place_id === null && isAtHome(one)))

  return (
    <>
      {rooms.map((room) => (
        <section key={room} class="room">
          {rooms.length === 1 && room === '' ? null : <h2>{room === '' ? here.say('no_room') : room}</h2>}
          <div class="places">
            {places
              .filter((place) => place.room === room)
              .map(({ id }) => (
                <PlaceCard key={id} {...all} place_id={id} />
              ))}
          </div>
        </section>
      ))}
      {hasLoose ? (
        <section class="room">
          <div class="places">
            <PlaceCard {...all} place_id={null} />
          </div>
        </section>
      ) : null}
    </>
  )
}

const Total = ({ here, pantry, thing }: Omit<InPantry, 'lists'> & { thing: Thing }) => {
  const { say } = here
  if (thing.always_at_home) return <span class="soft">{say('always_at_home')}</span>
  const total = inTotal(thing)
  if (total.level === 'not_counted') return <span class="soft">{say('not_at_home_yet')}</span>

  return <Amount here={here} household_id={pantry.household_id} stock={total} />
}

const onListText = (here: Here, { household_id }: ShownPantry, { list, item }: OnList): string =>
  [list.name, amountIn(here, household_id, item.total)].filter((one) => one !== '').join(', ')

const ThingTable = ({
  things,
  onOpen,
  ...all
}: InPantry & { things: readonly Thing[]; onOpen?: () => void }) => {
  const { here, pantry, lists } = all
  const { say } = here

  return (
    <div class="card">
      <table class="all-in-pantry">
        <thead>
          <tr>
            <th scope="col">{say('thing')}</th>
            <th scope="col">{say('in_total')}</th>
            <th scope="col">{say('where')}</th>
            <th scope="col">{say('on_a_list')}</th>
          </tr>
        </thead>
        <tbody>
          {things.map((thing) => (
            <tr key={thing.id}>
              <th scope="row">
                <a href={`/pantry/things/${thing.id}`} onClick={onOpen}>
                  {thing.name}
                </a>
              </th>
              <td>
                <Total here={here} pantry={pantry} thing={thing} />
              </td>
              <td class="soft">{whereAll(here, pantry, thing)}</td>
              <td class="soft">
                {(lists.get(thing.id) ?? []).map((one) => onListText(here, pantry, one)).join(' + ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const NeedsALook = ({ here, pantry }: InPantry) => {
  const kept = pantry.things.filter((thing) => thing.kept !== null)
  if (kept.length === 0) return null

  return (
    <section class="things kept" aria-label={here.say('needs_a_look')}>
      <header>
        <h2>{here.say('needs_a_look')}</h2>
      </header>
      <ul>
        {kept.map((thing) => (
          <li key={thing.id}>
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

const isCalled = ({ name, other_names, note }: Thing, wanted: string): boolean =>
  [name, ...other_names, note].some((one) => isNamed(one, wanted))

const Found = ({ wanted, onAdd, ...all }: InPantry & { wanted: string; onAdd: () => void }) => {
  const { here, pantry } = all
  const things = pantry.things.filter((thing) => isCalled(thing, wanted))
  const places = pantry.places.filter(({ name, room }) => isNamed(name, wanted) || isNamed(room, wanted))
  const remember = () =>
    history.replaceState(history.state, '', `/pantry?q=${encodeURIComponent(wanted.trim())}`)

  return (
    <>
      {things.length === 0 ? null : <ThingTable {...all} things={things} onOpen={remember} />}
      {places.length === 0 ? null : (
        <div class="places">
          {places.map(({ id }) => (
            <PlaceCard key={id} {...all} place_id={id} />
          ))}
        </div>
      )}
      {things.length + places.length > 0 ? null : (
        <div class="stack">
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

const isKnownAtHome = ({ stock, always_at_home }: Thing): boolean => stock.length > 0 || always_at_home

const Filled = ({ here, pantry }: { here: Here; pantry: ShownPantry }) => {
  const { say } = here
  const { query, route } = useLocation()
  const [wanted, setWanted] = useState(query['q'] ?? '')
  const [view, setView] = useState(localStorage.getItem(VIEW) === 'thing' ? 'thing' : 'place')
  const [adding, setAdding] = useState<string>()
  const lists = useMemo(() => onListsOf(here, pantry), [here.lists, pantry])
  const all = { here, pantry, lists }
  const isSearching = nameKey(wanted) !== ''

  return (
    <Page
      title={say('pantry')}
      actions={
        <>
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
          <Button onClick={() => route('/pantry/count')}>{say('count_place')}</Button>
          <Button look="main" icon="plus" onClick={() => setAdding('')}>
            {say('add_to_pantry')}
          </Button>
        </>
      }
    >
      <search class="where-is-it">
        <TextField
          label={say('where_is_it')}
          type="search"
          value={wanted}
          onValue={setWanted}
          placeholder={say('search_pantry')}
          autocomplete="off"
        />
      </search>
      {isSearching ? (
        <Found {...all} wanted={wanted} onAdd={() => setAdding(wanted.trim())} />
      ) : (
        <>
          <NeedsALook {...all} />
          {view === 'thing' ? (
            <ThingTable {...all} things={pantry.things.filter(isKnownAtHome)} />
          ) : (
            <ByPlace {...all} />
          )}
        </>
      )}
      {adding === undefined ? null : (
        <AddDialog here={here} pantry={pantry} name={adding} onClose={() => setAdding(undefined)} />
      )}
    </Page>
  )
}

export const PantryPage = ({ here }: { here: Here }) => {
  const { say, household, contact, copy } = here
  if (household === undefined) return <NotFound say={say} />
  const pantry = pantryOf(here, household.id)
  if (pantry === undefined) {
    const isComing = contact === 'asking' || (contact === 'good' && copy.read_by === null)

    return (
      <Page title={say('pantry')}>
        <p class="soft">{say(isComing ? 'waiting' : 'load_failed')}</p>
      </Page>
    )
  }

  return pantry.things.some(isKnownAtHome) ? (
    <Filled key={pantry.household_id} here={here} pantry={pantry} />
  ) : (
    <EmptyPantry key={pantry.household_id} here={here} pantry={pantry} />
  )
}
