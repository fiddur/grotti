import type { Stock, Thing } from '@grotti/shared'

import { isThere, nameKey } from '@grotti/shared'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Held, Spotted } from './spotted.ts'
import type { OnList } from './words.ts'

import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useKeptHere } from '../kept-here.ts'
import { useInOrder } from '../keys.ts'
import { isCutOff, keptBetween, nameOf } from '../lists/words.ts'
import { usePhone } from '../use-phone.ts'
import { roomsOf } from './sorting.ts'
import { Spot } from './spots.tsx'
import { bySpot, heldIn, onlyThese } from './spotted.ts'
import { alsoIn, howMany, howMuch, placeName, stockHere } from './words.ts'

export interface InPantry {
  here: Here
  pantry: ShownPantry
  lists: ReadonlyMap<string, OnList[]>
  sorted_as: string
}

export interface PutIn {
  place_id: string
  spot: string
}

interface InPlaces extends InPantry {
  onPutIn: (where: PutIn) => void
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
  if (others.length > 0) return <span class="sub">{alsoIn(pantry, others, say)}</span>
  const names = listNames(lists.get(thing.id))
  if (names !== '') return <span class="sub">{say('on_lists', { lists: names })}</span>
  const comment = thing.comments.at(-1)

  return comment === undefined ? null : (
    <span class="sub">
      <Icon name="comment" />
      <span class="one-line">
        {nameOf(here, comment.by)}: {comment.text}
      </span>
    </span>
  )
}

export const Amount = ({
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

const Rows = ({ held, within, ...all }: InPantry & { held: readonly Held[]; within: string }) => {
  const stocks = new Map(held.map(({ thing, stock }) => [thing, stock]))
  const things = useInOrder([...stocks.keys()], all.sorted_as)
  const rows = things.flatMap((thing) => {
    const stock = stocks.get(thing)

    return stock === undefined ? [] : [{ thing, stock }]
  })

  return (
    <ul class="rows">
      {rows.map(({ thing, stock }) => (
        <li key={thing.id} data-still={`thing ${thing.id} in ${within}`}>
          <a class="row" href={`/pantry/things/${thing.id}`}>
            <span class="grow">
              <strong>{thing.name}</strong>
              <About {...all} thing={thing} place_id={stock.place_id} />
            </span>
            <Amount here={all.here} household_id={all.pantry.household_id} stock={stock} />
          </a>
        </li>
      ))}
    </ul>
  )
}

const nameWithin = (place_id: string | null, spot: string): string => `${place_id ?? ''} ${nameKey(spot)}`

type InGroup = InPlaces & { group: Spotted; place_id: string }

const Folded = ({
  group: { spot, held },
  place_id,
  isOpen,
  onFold,
  onPutIn,
  ...all
}: InGroup & { isOpen: boolean; onFold: () => void }) => {
  const { say } = all.here
  const names = held.map(({ thing }) => thing.name).join(' · ')
  const within = nameWithin(place_id, spot)

  return (
    <section class="in-spot folded">
      <h4 data-still={`spot ${within}`}>
        <button type="button" class="row" aria-expanded={isOpen} onClick={onFold}>
          <Spot big>{spot}</Spot>
          <span class="grow stays">
            <span aria-hidden={isOpen}>{names}</span>
            {isOpen || held.length === 0 ? <small>{howMany(held.length, say)}</small> : null}
          </span>
          <Icon name="down" />
        </button>
      </h4>
      {isOpen ? (
        <div class="inner">
          {held.length === 0 ? null : <Rows {...all} held={held} within={within} />}
          <div class="buttons" data-still={`more in ${within}`}>
            <a class="button quiet" href={`/pantry/count/${place_id}?spot=${encodeURIComponent(spot)}`}>
              <Icon name="tick" />
              {say('count_exactly', { spot })}
            </a>
            <Button look="quiet" icon="plus" onClick={() => onPutIn({ place_id, spot })}>
              {say('put_more_in', { spot })}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

const InSpot = ({
  group: { spot, held },
  place_id,
  ...all
}: InPantry & { group: Spotted; place_id: string }) => (
  <section class="in-spot">
    <header>
      <h4>
        <Spot big>{spot}</Spot>
      </h4>
      <small>{howMany(held.length, all.here.say)}</small>
    </header>
    {held.length === 0 ? null : <Rows {...all} held={held} within={nameWithin(place_id, spot)} />}
  </section>
)

const MANY_SPOTS = 3

export const PlaceCard = ({
  place_id,
  only,
  ...all
}: InPlaces & { place_id: string | null; only?: readonly string[] }) => {
  const { here, pantry } = all
  const { say } = here
  const is_phone = usePhone()
  const [open, setOpen] = useKeptHere(`grotti_${only === undefined ? 'open' : 'folded'}_in_${place_id ?? ''}`)
  const held = heldIn(pantry.things, place_id, isThere)
  const all_groups = bySpot(pantry.things, place_id, held)
  const groups = only === undefined ? all_groups : onlyThese(all_groups, only)
  const loose = groups.find(({ spot }) => spot === '')
  const spotted = groups.filter(({ spot }) => spot !== '')
  const count = only === undefined ? held.length : new Set(groups.flatMap((group) => group.held)).size
  const isOpen = (spot: string) => open.includes(nameKey(spot)) !== (only !== undefined)
  const fold = (spot: string) => {
    const key = nameKey(spot)
    setOpen(open.includes(key) ? open.filter((one) => one !== key) : [...open, key])
  }
  const rows =
    loose === undefined ? null : <Rows {...all} held={loose.held} within={nameWithin(place_id, '')} />

  return (
    <section class={spotted.length >= MANY_SPOTS ? 'card in-place many' : 'card in-place'}>
      <header>
        <h3>{placeName(pantry, place_id, say)}</h3>
        <small>{howMany(count, say)}</small>
      </header>
      {spotted.length === 0 || place_id === null ? (
        rows
      ) : (
        <div class="spots">
          {rows}
          {spotted.map((group) =>
            is_phone ? (
              <Folded
                key={nameKey(group.spot)}
                {...all}
                place_id={place_id}
                group={group}
                isOpen={isOpen(group.spot)}
                onFold={() => fold(group.spot)}
              />
            ) : (
              <InSpot key={nameKey(group.spot)} {...all} place_id={place_id} group={group} />
            ),
          )}
        </div>
      )}
    </section>
  )
}

export const ByPlace = ({ room: chosen, ...all }: InPlaces & { room: string | undefined }) => {
  const { here, pantry } = all
  const { places, things } = pantry
  const rooms = roomsOf(pantry)
  const isLoose = things.some(({ stock }) => stock.some((one) => one.place_id === null && isThere(one)))

  return (
    <>
      {rooms
        .filter((room) => chosen === undefined || room === chosen)
        .map((room) => (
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
      {isLoose && chosen === undefined ? (
        <section class="room">
          <div class="places">
            <PlaceCard {...all} place_id={null} />
          </div>
        </section>
      ) : null}
    </>
  )
}
