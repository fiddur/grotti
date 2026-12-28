import type { Thing } from '@grotti/shared'

import { readItem, spotIn, spotsIn } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { newId } from '../copy/new-id.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Form, TextField } from '../form.tsx'
import { countInput, readAmount, thingNamed } from './amounts.ts'
import { NOWHERE } from './putting.ts'
import { SpotField } from './spots.tsx'
import { howMuch, isAtHome, placeName, stockHere } from './words.ts'

export const placeOptions = ({ places }: ShownPantry, { say }: Here) => [
  ...places.map(({ id, name, room }) => ({
    value: id,
    label:
      places.some((other) => other.id !== id && other.name === name) && room !== ''
        ? `${name}, ${room}`
        : name,
  })),
  { value: NOWHERE, label: say('without_place') },
]

const usualPlace = (pantry: ShownPantry, thing: Thing | undefined): string => {
  const usual =
    thing?.usual_place_id ?? (thing === undefined ? undefined : stockHere(thing, pantry)[0]?.place_id)

  return usual ?? pantry.places[0]?.id ?? NOWHERE
}

export const AddDialog = ({
  here,
  pantry,
  name: first,
  where,
  onAdded = () => {},
  onClose,
}: {
  here: Here
  pantry: ShownPantry
  name: string
  where?: { place_id: string; spot: string }
  onAdded?: () => void
  onClose: () => void
}) => {
  const { say, live } = here
  const { household_id, things } = pantry
  const [name, setName] = useState(first)
  const [amount, setAmount] = useState('')
  const [chosen, setChosen] = useState(where?.place_id)
  const [chosen_spot, setSpot] = useState(where?.spot)
  const [problem, setProblem] = useState<string>()
  const written = readItem(name)
  const known = thingNamed(things, written.name) ?? thingNamed(things, name)
  const place = chosen ?? usualPlace(pantry, known)
  const spots = place === NOWHERE ? [] : spotsIn(things, place)
  const own_spot = known === undefined ? '' : spotIn(known, place)
  const spot = chosen_spot ?? own_spot
  const there = known?.stock.find((stock) => (stock.place_id ?? NOWHERE) === place && isAtHome(stock))

  const putThere = (thing: Thing) => {
    if (spot === own_spot) return
    void live
      .make({
        operation: 'set_stock',
        input: { thing_id: thing.id, place_id: place === NOWHERE ? null : place, spot },
      })
      .then(onAdded)
  }
  const save = () => {
    const quantity = readAmount(amount)
    if (quantity === undefined) return setProblem(say('amount_wrong'))
    const in_name = written.amount === null ? null : { amount: written.amount, unit: written.unit }
    const isInName = quantity === null && in_name !== null && thingNamed(things, name) === undefined
    if (known !== undefined && there !== undefined && quantity === null && !isInName) putThere(known)
    else {
      const stock = {
        ...(place === NOWHERE ? {} : { place_id: place }),
        ...(spot === own_spot ? {} : { spot }),
        ...countInput(isInName ? in_name : quantity),
      }
      const wanted = isInName ? written.name : (known?.name ?? name.trim())
      void live
        .make({
          operation: 'add_things',
          input: { household_id, things: [{ id: newId(), name: wanted, stock: [stock] }] },
        })
        .then(onAdded)
    }

    return onClose()
  }

  return (
    <Dialog title={say('add_to_pantry')} say={say} onClose={onClose}>
      <Form doing={{ problem }} onSubmit={save}>
        <TextField
          label={say('what_is_it')}
          value={name}
          onValue={setName}
          required
          pattern=".*\S.*"
          autocomplete="off"
          options={things.map((thing) => thing.name)}
        />
        <TextField
          label={say('amount_if_known')}
          value={amount}
          onValue={setAmount}
          autocomplete="off"
          maxLength={60}
          {...(there === undefined
            ? {}
            : { hint: say('replaces_amount', { amount: howMuch(here, household_id, there) }) })}
        />
        <Choice
          label={say('place')}
          value={place}
          options={placeOptions(pantry, here)}
          onValue={(one) => {
            setChosen(one)
            setSpot(undefined)
          }}
        />
        {spots.length === 0 ? null : (
          <SpotField
            here={here}
            name={known?.name ?? name.trim()}
            place={placeName(pantry, place, say)}
            spots={spots}
            spot={spot}
            onChosen={setSpot}
          />
        )}
        <div class="buttons">
          <Button look="main" type="submit">
            {say('add')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}
