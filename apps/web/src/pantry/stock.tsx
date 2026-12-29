import type { Stock, Thing } from '@grotti/shared'

import { spotIn, spotsIn } from '@grotti/shared'
import { useMemo, useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Going } from './counting.ts'

import { AmountField } from '../amount-field.tsx'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Form, TextField } from '../form.tsx'
import { amountIn } from '../lists/words.ts'
import { Segmented } from '../segmented.tsx'
import { placeOptions } from './add.tsx'
import { amountInput, readAmount } from './amounts.ts'
import { createCounting, isUnreadable, levelShown } from './counting.ts'
import { SpotButton, SpotField } from './spots.tsx'
import { placeName, whoDid } from './words.ts'

export interface InPlace {
  here: Here
  pantry: ShownPantry
  thing: Thing
  stock: Stock
}

export const useCounting = ({
  here: { live },
  thing: { id: thing_id },
  stock,
}: Pick<InPlace, 'here' | 'thing' | 'stock'>) => {
  const { place_id, level } = stock
  const [going, setGoing] = useState<Going>()
  const [times_chosen, setTimesChosen] = useState(0)
  const { write, choose } = useMemo(
    () =>
      createCounting((counted) =>
        live.make({ operation: 'set_stock', input: { thing_id, place_id, ...counted } }),
      ),
    [live, thing_id, place_id],
  )

  return {
    level: levelShown(level, going),
    times_chosen,
    write,
    choose: (wanted: Parameters<typeof choose>[0]): boolean => {
      const isChosen = choose(wanted, stock)
      if (isChosen && (wanted !== 'some' || !isUnreadable(going))) setTimesChosen((times) => times + 1)

      return isChosen
    },
    onGoing: (text: string | undefined) => setGoing(text === undefined ? undefined : { text, over: level }),
  }
}

type Counting = ReturnType<typeof useCounting>

type InField = Pick<InPlace, 'here' | 'stock'> & {
  label: string
  counting: Counting
  onCounted?: () => void
}

export const StockLevel = ({ here: { say }, label, counting, onCounted }: Omit<InField, 'stock'>) => {
  const { level } = counting

  return (
    <Segmented
      label={label}
      value={level === 'not_counted' ? undefined : level}
      options={[
        { value: 'plenty', label: say('level_plenty') },
        { value: 'some', label: say('level_some') },
        { value: 'out', label: say('level_out') },
      ]}
      onValue={(wanted) => {
        if (counting.choose(wanted)) onCounted?.()
      }}
    />
  )
}

export const StockAmount = ({
  here,
  pantry: { household_id },
  stock,
  label,
  small = false,
  counting,
  onCounted,
}: InField & Pick<InPlace, 'pantry'> & { small?: boolean }) => (
  <AmountField
    key={counting.times_chosen}
    here={here}
    label={label}
    small={small}
    is_faint={counting.level === 'out'}
    now={amountIn(here, household_id, stock.amounts)}
    said={stock.level}
    onAmount={(quantity) => {
      counting.write(quantity)
      onCounted?.()
    }}
    onGoing={counting.onGoing}
  />
)

export const PlaceDialog = ({
  here,
  pantry,
  thing,
  title,
  text,
  label,
  hint,
  not_in,
  needs_some = false,
  action,
  onChosen,
  onClose,
}: {
  here: Here
  pantry: ShownPantry
  thing: Thing
  title: string
  text?: string
  label: string
  hint?: string
  not_in: readonly (string | null)[]
  needs_some?: boolean
  action: string
  onChosen: (where: { place_id: string | null; spot?: string }, amount: ReturnType<typeof readAmount>) => void
  onClose: () => void
}) => {
  const { say } = here
  const options = placeOptions(pantry, here).filter(
    ({ value }) => !not_in.includes(value === '' ? null : value),
  )
  const [place, setPlace] = useState(options[0]?.value ?? '')
  const [chosen, setChosen] = useState<string>()
  const place_id = place === '' ? null : place
  const spots = place_id === null ? [] : spotsIn(pantry.things, place_id)
  const [amount, setAmount] = useState('')
  const [problem, setProblem] = useState<string>()

  return (
    <Dialog title={title} say={say} onClose={onClose}>
      {text === undefined ? null : <p>{text}</p>}
      <Form
        doing={{ problem }}
        onSubmit={() => {
          const quantity = readAmount(amount)
          if (quantity === undefined) return setProblem(say('amount_wrong'))
          if (needs_some && quantity?.amount === 0) return setProblem(say('move_nothing'))
          onChosen({ place_id, ...(chosen === undefined ? {} : { spot: chosen }) }, quantity)

          return onClose()
        }}
      >
        <Choice
          label={label}
          value={place}
          options={options}
          onValue={(one) => {
            setPlace(one)
            setChosen(undefined)
          }}
        />
        {spots.length === 0 ? null : (
          <SpotField
            here={here}
            name={thing.name}
            place={placeName(pantry, place_id, say)}
            spots={spots}
            spot={chosen ?? spotIn(thing, place_id)}
            onChosen={setChosen}
          />
        )}
        <TextField
          label={say('amount_if_known')}
          value={amount}
          onValue={setAmount}
          autocomplete="off"
          maxLength={60}
          {...(hint === undefined ? {} : { hint })}
        />
        <div class="buttons">
          <Button look="main" type="submit">
            {action}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}

export const StockCard = (all: InPlace) => {
  const { here, pantry, thing, stock } = all
  const { say, live } = here
  const { place_id } = stock
  const [isMoving, setMoving] = useState(false)
  const has_elsewhere = place_id !== null || pantry.places.length > 0
  const counting = useCounting(all)
  const place = placeName(pantry, place_id, say)
  const room = pantry.places.find(({ id }) => id === place_id)?.room ?? ''

  return (
    <section class="card stock" data-still={`stock ${place_id ?? ''}`}>
      <header>
        <div>
          <h2>{place}</h2>
          {room === '' ? null : <small>{room}</small>}
        </div>
        {place_id === null ? null : (
          <SpotButton
            here={here}
            name={thing.name}
            place={place}
            spots={spotsIn(pantry.things, place_id)}
            spot={stock.spot}
            text={say('amount_stays', { name: thing.name })}
            look="badge"
            onChosen={(spot) =>
              void live.make({ operation: 'set_stock', input: { thing_id: thing.id, place_id, spot } })
            }
          />
        )}
      </header>
      <StockLevel
        here={here}
        label={place_id === null ? say('how_much_without_place') : say('how_much_in', { place })}
        counting={counting}
      />
      <StockAmount
        here={here}
        pantry={pantry}
        stock={stock}
        label={say('amount_if_known')}
        counting={counting}
      />
      <p class="hint">{whoDid(here, stock)}</p>
      <div class="buttons halves" data-still={`use stock ${place_id ?? ''}`}>
        <Button icon="move" off={stock.level === 'out' || !has_elsewhere} onClick={() => setMoving(true)}>
          {say('move_it')}
        </Button>
        <Button
          off={stock.level === 'out'}
          onClick={() => void live.make({ operation: 'use_up', input: { thing_id: thing.id, place_id } })}
        >
          {say('used_up')}
        </Button>
      </div>
      {isMoving ? (
        <PlaceDialog
          here={here}
          pantry={pantry}
          thing={thing}
          title={say('move_thing', { name: thing.name })}
          text={
            place_id === null
              ? say('move_from_nowhere')
              : say('move_from', { place: [place, stock.spot].filter((one) => one !== '').join(' ') })
          }
          label={say('move_to')}
          hint={say('move_all_hint')}
          not_in={[place_id]}
          needs_some
          action={say('move_it')}
          onChosen={({ place_id: to_place_id, spot }, amount) =>
            void live.make({
              operation: 'move_stock',
              input: {
                thing_id: thing.id,
                from_place_id: place_id,
                to_place_id,
                ...(spot === undefined ? {} : { spot }),
                ...amountInput(amount ?? null),
              },
            })
          }
          onClose={() => setMoving(false)}
        />
      ) : null}
    </section>
  )
}
