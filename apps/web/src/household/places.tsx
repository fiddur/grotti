import type { Place } from '@grotti/shared'

import { useMemo, useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call } from '../api.ts'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { Sortable } from '../sortable.tsx'
import { useDoing } from '../use.ts'

const roomsOf = (places: readonly Place[]): { room: string; places: Place[] }[] =>
  [...new Set(places.map(({ room }) => room))].map((room) => ({
    room,
    places: places.filter((place) => place.room === room),
  }))

const positionAmong = (all: readonly Place[], room: readonly Place[], moved: Place): number => {
  const others = all.filter(({ id }) => id !== moved.id)
  const place = room.findIndex(({ id }) => id === moved.id)
  const [next, before] = [room[place + 1], room[place - 1]]
  if (next !== undefined) return others.findIndex(({ id }) => id === next.id)

  return others.findIndex(({ id }) => id === before?.id) + 1
}

const PlaceForm = ({
  here: { say },
  household: { id: household_id, places },
  put,
  place,
  onClose,
}: InHousehold & { place: Place | undefined; onClose: () => void }) => {
  const [name, setName] = useState(place?.name ?? '')
  const [room, setRoom] = useState(place?.room ?? '')
  const [isRemoving, setRemoving] = useState(false)
  const doing = useDoing(say)
  const save = async () => {
    put(
      place === undefined
        ? await call('add_place', { household_id, name, room })
        : await call('update_place', { place_id: place.id, name, room }),
    )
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
    </Dialog>
  )
}

export const Places = (all: InHousehold) => {
  const { here, household, put } = all
  const { say } = here
  const { places, role } = household
  const [chosen, setChosen] = useState<Place | 'new'>()
  const doing = useDoing(say)
  const rooms = useMemo(() => roomsOf(places), [places])
  const canChange = role === 'runs'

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
                  ? (order, moved) =>
                      void doing.run(async () =>
                        put(
                          await call('update_place', {
                            place_id: moved.id,
                            position: positionAmong(places, order, moved),
                          }),
                        ),
                      )
                  : undefined
              }
            >
              {(place) =>
                canChange ? (
                  <button type="button" class="row" onClick={() => setChosen(place)}>
                    <strong>{place.name}</strong>
                  </button>
                ) : (
                  <span class="row">
                    <strong>{place.name}</strong>
                  </span>
                )
              }
            </Sortable>
          </section>
        ))
      )}
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {chosen === undefined ? null : (
        <PlaceForm
          {...all}
          place={chosen === 'new' ? undefined : chosen}
          onClose={() => setChosen(undefined)}
        />
      )}
    </Card>
  )
}
