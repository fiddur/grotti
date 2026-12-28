import type { Stock, Thing } from '@grotti/shared'

import { useMemo, useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Counting } from './counting.ts'

import { AmountField } from '../amount-field.tsx'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Form, TextField } from '../form.tsx'
import { amountIn } from '../lists/words.ts'
import { Segmented } from '../segmented.tsx'
import { placeOptions } from './add.tsx'
import { amountInput, readAmount } from './amounts.ts'
import { createCounting } from './counting.ts'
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
  stock: { place_id },
}: Pick<InPlace, 'here' | 'thing' | 'stock'>): Counting =>
  useMemo(
    () =>
      createCounting((counted) =>
        live.make({ operation: 'set_stock', input: { thing_id, place_id, ...counted } }),
      ),
    [live, thing_id, place_id],
  )

type InField = Pick<InPlace, 'here' | 'stock'> & {
  label: string
  counting: Counting
  onCounted?: () => void
}

export const StockLevel = ({ here: { say }, stock, label, counting, onCounted }: InField) => {
  const { level } = stock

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
        if (counting.choose(wanted, stock)) onCounted?.()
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
    here={here}
    label={label}
    small={small}
    now={amountIn(here, household_id, stock.amounts)}
    onAmount={(quantity) => {
      counting.write(quantity)
      onCounted?.()
    }}
  />
)

export const PlaceDialog = ({
  here,
  pantry,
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
  title: string
  text?: string
  label: string
  hint?: string
  not_in: readonly (string | null)[]
  needs_some?: boolean
  action: string
  onChosen: (place_id: string | null, amount: ReturnType<typeof readAmount>) => void
  onClose: () => void
}) => {
  const { say } = here
  const options = placeOptions(pantry, here).filter(
    ({ value }) => !not_in.includes(value === '' ? null : value),
  )
  const [place, setPlace] = useState(options[0]?.value ?? '')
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
          onChosen(place === '' ? null : place, quantity)

          return onClose()
        }}
      >
        <Choice label={label} value={place} options={options} onValue={setPlace} />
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
  const where = [pantry.places.find(({ id }) => id === place_id)?.room ?? '', stock.spot]
    .filter((one) => one !== '')
    .join(', ')

  return (
    <section class="card stock">
      <header>
        <div>
          <h2>{place}</h2>
          {where === '' ? null : <small>{where}</small>}
        </div>
      </header>
      <StockLevel
        here={here}
        stock={stock}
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
      <div class="buttons halves">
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
          title={say('move_thing', { name: thing.name })}
          text={place_id === null ? say('move_from_nowhere') : say('move_from', { place })}
          label={say('move_to')}
          hint={say('move_all_hint')}
          not_in={[place_id]}
          needs_some
          action={say('move_it')}
          onChosen={(to_place_id, amount) =>
            void live.make({
              operation: 'move_stock',
              input: {
                thing_id: thing.id,
                from_place_id: place_id,
                to_place_id,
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
