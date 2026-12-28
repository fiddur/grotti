import type { Say, Stock, Thing } from '@grotti/shared'

import { hasId, readItem } from '@grotti/shared'
import { useEffect, useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { newId } from '../copy/new-id.ts'
import { sinceOf } from '../dates.ts'
import { focusSomewhere } from '../dialog.tsx'
import { Button } from '../form.tsx'
import { WithoutHousehold } from '../household/without.tsx'
import { Icon } from '../icons.tsx'
import { useKeys } from '../keys.ts'
import { whoIs } from '../lists/words.ts'
import { Page, useTitle } from '../page.tsx'
import { countInput, thingNamed } from './amounts.ts'
import { countAgain } from './counting.ts'
import { PantryNotHere } from './not-here.tsx'
import { StockAmount, StockLevel, useCounting } from './stock.tsx'
import { findIn, howMany, isAtHome, pantryOf, placeName } from './words.ts'

const NOWHERE = 'none'

interface InCount {
  here: Here
  pantry: ShownPantry
}

const stockAt = ({ stock }: Thing, place_id: string | null): Stock | undefined =>
  stock.find((one) => one.place_id === place_id)

const orderedAt = ({ things }: ShownPantry, place_id: string | null): string[] => {
  const held = things.flatMap((thing) => {
    const stock = stockAt(thing, place_id)

    return stock === undefined ? [] : [{ id: thing.id, stock }]
  })

  return [
    ...held.filter(({ stock }) => isAtHome(stock)),
    ...held.filter(({ stock }) => !isAtHome(stock)),
  ].map(({ id }) => id)
}

const Row = ({
  here,
  pantry,
  thing,
  stock,
  onCounted,
}: InCount & { thing: Thing; stock: Stock; onCounted: () => void }) => {
  const { say, lang } = here
  const { counted_by, counted_at } = stock
  const counting = useCounting({ here, thing, stock })

  return (
    <li class="to-count">
      <div class="grow">
        <a href={`/pantry/things/${thing.id}`}>{thing.name}</a>
        <small>
          {counted_by === null || counted_at === null
            ? say('not_counted_yet')
            : say('counted_when', {
                who: whoIs(here, counted_by),
                when: sinceOf(counted_at, { lang, say }, 'inside'),
              })}
        </small>
      </div>
      <StockAmount
        here={here}
        pantry={pantry}
        stock={stock}
        label={say('amount_of', { name: thing.name })}
        small
        counting={counting}
        onCounted={onCounted}
      />
      <StockLevel here={here} stock={stock} label={thing.name} counting={counting} onCounted={onCounted} />
    </li>
  )
}

const More = ({
  here: { say, live },
  pantry: { household_id, things },
  place_id,
  onAdded,
}: InCount & { place_id: string | null; onAdded: (id: string) => void }) => {
  const [text, setText] = useState('')
  const [told, setTold] = useState('')
  const finish = (id: string | undefined, outcome: string) => {
    if (id !== undefined) onAdded(id)
    setText('')
    setTold(outcome)
  }
  const seenAgain = ({ id, name }: Thing, there: Stock) => {
    const counted = countAgain(there)
    if (there.level === 'plenty' || counted === undefined) {
      return finish(undefined, say('listed_already', { name }))
    }
    void live.make({ operation: 'set_stock', input: { thing_id: id, place_id, ...counted } })

    return finish(id, say('counted_now', { name }))
  }
  const add = () => {
    const known = thingNamed(things, text)
    const { name, amount, unit } =
      known === undefined ? readItem(text) : { name: known.name, amount: null, unit: null }
    if (name === '') return undefined
    const there = known === undefined ? undefined : stockAt(known, place_id)
    if (known !== undefined && there !== undefined && isAtHome(there)) return seenAgain(known, there)
    const id = newId()
    const stock = {
      ...(place_id === null ? {} : { place_id }),
      ...countInput(amount === null ? null : { amount, unit }),
    }
    void live.make({
      operation: 'add_things',
      input: { household_id, things: [{ id, name, stock: [stock] }] },
    })

    return finish(known?.id ?? thingNamed(things, name)?.id ?? id, say('counted_now', { name }))
  }

  return (
    <section class="add more-things">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <label for="more-things">{say('more_things')}</label>
        <div class="beside">
          <input
            id="more-things"
            value={text}
            placeholder={say('more_things_example')}
            maxLength={200}
            autocomplete="off"
            enterkeyhint="done"
            aria-describedby="more-things-hint"
            onInput={({ currentTarget }) => {
              setText(currentTarget.value)
              setTold('')
            }}
          />
          <Button type="submit" icon="plus">
            {say('add')}
          </Button>
        </div>
      </form>
      <p class="hint" id="more-things-hint" aria-live="polite">
        {told === '' ? say('more_things_hint') : told}
      </p>
    </section>
  )
}

const Counting = ({ here, pantry, place_id }: InCount & { place_id: string | null }) => {
  const { say } = here
  const [first] = useState(() => orderedAt(pantry, place_id))
  const [counted, setCounted] = useState<readonly string[]>([])
  const keyOf = useKeys()
  const now = orderedAt(pantry, place_id)
  const rows = [...new Set([...first, ...now].flatMap((id) => findIn(pantry, id) ?? []))].flatMap((thing) => {
    const stock = stockAt(thing, place_id)

    return stock === undefined ? [] : [{ thing, stock }]
  })
  const count = (id: string) => setCounted((before) => [...before.filter((one) => one !== id), id])
  const place = placeName(pantry, place_id, say)
  useTitle(place)

  return (
    <div class="count-page">
      <header class="page-head with-back">
        <a class="round" href="/pantry/count" aria-label={say('count_which')}>
          <Icon name="back" />
        </a>
        <div>
          <h1 tabIndex={-1}>{place}</h1>
          <p class="soft">{say('count_text')}</p>
        </div>
        <span class="chip" role="status">
          {say('counted_of', {
            count: rows.filter(({ thing }) => counted.some((id) => hasId(thing, id))).length,
            total: rows.length,
          })}
        </span>
      </header>
      {rows.length === 0 ? null : (
        <section class="card">
          <ul class="rows">
            {rows.map(({ thing, stock }) => (
              <Row
                key={keyOf(thing)}
                here={here}
                pantry={pantry}
                thing={thing}
                stock={stock}
                onCounted={() => count(thing.id)}
              />
            ))}
          </ul>
        </section>
      )}
      <More here={here} pantry={pantry} place_id={place_id} onAdded={count} />
      <div class="buttons at-end">
        <a class="button main" href="/pantry">
          {say('done')}
        </a>
      </div>
    </div>
  )
}

const WhichPlace = ({ here, pantry }: InCount) => {
  const { say } = here
  const { places, things } = pantry
  const howManyIn = (place_id: string | null): number =>
    things.filter(({ stock }) => stock.some((one) => one.place_id === place_id && isAtHome(one))).length
  const all = [
    ...places.map(({ id, name, room }) => ({ path: id, name, room, count: howManyIn(id) })),
    { path: NOWHERE, name: say('without_place'), room: '', count: howManyIn(null) },
  ].filter(({ path, count }) => path !== NOWHERE || count > 0 || places.length === 0)

  return (
    <Page title={say('count_place')} text={say('count_which')}>
      <div class="card ways">
        <ul class="rows">
          {all.map(({ path, name, room, count }) => (
            <li key={path}>
              <a class="row" href={`/pantry/count/${path}`}>
                <span class="grow">
                  <strong>{name}</strong>
                  <small>{[room, howMany(count, say)].filter((one) => one !== '').join(', ')}</small>
                </span>
                <Icon name="next" />
              </a>
            </li>
          ))}
        </ul>
      </div>
      <p>
        <a href="/pantry">{say('back_to_pantry')}</a>
      </p>
    </Page>
  )
}

const PlaceGone = ({ say }: { say: Say }) => {
  useEffect(focusSomewhere, [])

  return (
    <Page title={say('place_gone')} text={say('place_gone_text')}>
      <div class="buttons">
        <a class="button plain" href="/pantry">
          {say('back_to_pantry')}
        </a>
      </div>
    </Page>
  )
}

export const CountPage = ({ here, params: { place } }: { here: Here; params: { place?: string } }) => {
  const { say, household } = here
  if (household === undefined) return <WithoutHousehold here={here} title={say('count_place')} />
  const pantry = pantryOf(here, household.id)
  if (pantry === undefined) return <PantryNotHere here={here} title={say('count_place')} />
  if (place === undefined) return <WhichPlace here={here} pantry={pantry} />
  if (place !== NOWHERE && !pantry.places.some(({ id }) => id === place)) return <PlaceGone say={say} />

  return <Counting key={place} here={here} pantry={pantry} place_id={place === NOWHERE ? null : place} />
}
