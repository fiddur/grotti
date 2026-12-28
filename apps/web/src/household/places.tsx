import type { Place } from '@grotti/shared'

import { useMemo, useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call } from '../api.ts'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { howMany, isAtHome, pantryOf } from '../pantry/words.ts'
import { MoveButtons, Sortable } from '../sortable.tsx'
import { useDoing } from '../use.ts'
import { indexAmong } from './order.ts'

const roomsOf = (places: readonly Place[]): { room: string; places: Place[] }[] =>
  [...new Set(places.map(({ room }) => room))].map((room) => ({
    room,
    places: places.filter((place) => place.room === room),
  }))

const changeOf = (place: Place, { name, room }: Pick<Place, 'name' | 'room'>) => ({
  ...(name.trim() === place.name ? {} : { name }),
  ...(room.trim() === place.room ? {} : { room }),
})

type Move = (order: Place[], moved: Place) => Promise<void>

const PlaceForm = ({
  here: { say },
  household: { id: household_id, places },
  put,
  place,
  move,
  onClose,
}: InHousehold & { place: Place | undefined; move: Move; onClose: () => void }) => {
  const [name, setName] = useState(place?.name ?? '')
  const [room, setRoom] = useState(place?.room ?? '')
  const [isRemoving, setRemoving] = useState(false)
  const doing = useDoing(say)
  const save = async () => {
    if (place === undefined) put(await call('add_place', { household_id, name, room }))
    else {
      const change = changeOf(place, { name, room })
      if (Object.keys(change).length > 0) put(await call('update_place', { place_id: place.id, ...change }))
    }
    onClose()
  }

  if (isRemoving && place !== undefined) {
    return (
      <Confirm
        title={say('remove_place')}
        text={say('remove_place_text')}
        action={say('remove')}
        say={say}
        onClose={onClose}
        act={async () => put(await call('remove_place', { place_id: place.id }))}
      />
    )
  }

  return (
    <Dialog title={place?.name ?? say('add_place')} say={say} onClose={onClose}>
      <Form doing={doing} onSubmit={() => void doing.run(save)}>
        <TextField label={say('place_name')} value={name} onValue={setName} required autocomplete="off" />
        <TextField
          label={say('room')}
          hint={say('room_text')}
          value={room}
          onValue={setRoom}
          autocomplete="off"
          options={roomsOf(places).flatMap((one) => (one.room === '' ? [] : [one.room]))}
        />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy}>
            {say(place === undefined ? 'add' : 'save')}
          </Button>
          {place === undefined ? null : (
            <Button look="quiet" onClick={() => setRemoving(true)}>
              {say('remove_place')}
            </Button>
          )}
        </div>
      </Form>
      {place === undefined ? null : (
        <MoveButtons
          items={places.filter((one) => one.room === place.room)}
          item={place}
          busy={doing.busy}
          say={say}
          onOrder={(order, moved) => doing.run(() => move(order, moved))}
        />
      )}
    </Dialog>
  )
}

export const Places = (all: InHousehold) => {
  const { here, household, put } = all
  const { say } = here
  const { id: household_id, places, role } = household
  const [chosen, setChosen] = useState<Place | 'new'>()
  const doing = useDoing(say)
  const rooms = useMemo(() => roomsOf(places), [places])
  const canChange = role === 'runs'
  const pantry = pantryOf(here, household_id)
  const howManyIn = (place_id: string) =>
    (pantry?.things ?? []).filter(({ stock }) =>
      stock.some((one) => one.place_id === place_id && isAtHome(one)),
    ).length
  const move: Move = async (order, moved) => {
    const now = await call('get_household', { household_id })
    put(now)
    const position = indexAmong(now.places, order, moved)
    put(await call('update_place', { place_id: moved.id, position }))
  }

  return (
    <Card
      title={say('places')}
      action={
        canChange ? (
          <Button icon="plus" onClick={() => setChosen('new')}>
            {say('add_place')}
          </Button>
        ) : undefined
      }
    >
      {places.length === 0 ? (
        <p class="soft">{say(canChange ? 'no_places' : 'no_places_member')}</p>
      ) : (
        rooms.map(({ room, places: held }) => (
          <section key={room}>
            {rooms.length === 1 && room === '' ? null : <h3>{room === '' ? say('no_room') : room}</h3>}
            <Sortable
              items={held}
              say={say}
              onOrder={
                canChange && held.length > 1
                  ? (order, moved) => doing.run(() => move(order, moved))
                  : undefined
              }
            >
              {(place) => (
                <>
                  {canChange ? (
                    <button type="button" class="row" onClick={() => setChosen(place)}>
                      <strong>{place.name}</strong>
                    </button>
                  ) : (
                    <span class="row">
                      <strong>{place.name}</strong>
                    </span>
                  )}
                  <small>{howMany(howManyIn(place.id), say)}</small>
                </>
              )}
            </Sortable>
          </section>
        ))
      )}
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {chosen === undefined ? null : (
        <PlaceForm
          {...all}
          place={chosen === 'new' ? undefined : chosen}
          move={move}
          onClose={() => setChosen(undefined)}
        />
      )}
    </Card>
  )
}
