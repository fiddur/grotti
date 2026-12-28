import type { Say, Stock, Thing } from '@grotti/shared'

import { hasId, isThere, nameKey, readItem, spotsHolding, spotsIn } from '@grotti/shared'
import { useLocation } from 'preact-iso'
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
import { Spot } from './spots.tsx'
import { isSameSpot } from './spotted.ts'
import { StockAmount, StockLevel, useCounting } from './stock.tsx'
import { findIn, howMany, pantryOf, placeName } from './words.ts'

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

  return [...held.filter(({ stock }) => isThere(stock)), ...held.filter(({ stock }) => !isThere(stock))].map(
    ({ id }) => id,
  )
}

const isHeldIn = (
  things: readonly Thing[],
  place_id: string | null,
  written: string,
  spot: string,
): boolean => spotsHolding(written, spotsIn(things, place_id)).some((one) => isSameSpot(one, spot))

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
  spot,
  onAdded,
}: InCount & { place_id: string | null; spot: string; onAdded: (id: string) => void }) => {
  const [text, setText] = useState('')
  const [told, setTold] = useState('')
  const finish = (id: string | undefined, outcome: string) => {
    if (id !== undefined) onAdded(id)
    setText('')
    setTold(outcome)
  }
  const seenAgain = ({ id, name }: Thing, there: Stock) => {
    const counted = there.level === 'plenty' ? undefined : countAgain(there)
    const is_elsewhere = spot !== '' && !isHeldIn(things, place_id, there.spot, spot)
    if (counted === undefined && !is_elsewhere) return finish(undefined, say('listed_already', { name }))
    void live.make({
      operation: 'set_stock',
      input: { thing_id: id, place_id, ...(is_elsewhere ? { spot } : {}), ...counted },
    })

    return counted === undefined
      ? finish(undefined, say('is_there_now', { name, spot }))
      : finish(id, say('counted_now', { name }))
  }
  const add = () => {
    const known = thingNamed(things, text)
    const { name, amount, unit } =
      known === undefined ? readItem(text) : { name: known.name, amount: null, unit: null }
    if (name === '') return undefined
    const there = known === undefined ? undefined : stockAt(known, place_id)
    if (known !== undefined && there !== undefined && isThere(there)) return seenAgain(known, there)
    const id = newId()
    const stock = {
      ...(place_id === null ? {} : { place_id }),
      ...(spot === '' ? {} : { spot }),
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
        <label for="more-things">{spot === '' ? say('more_things') : say('more_in', { spot })}</label>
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
  const { query, route } = useLocation()
  const now = orderedAt(pantry, place_id)
  const rows = [...new Set([...first, ...now].flatMap((id) => findIn(pantry, id) ?? []))].flatMap((thing) => {
    const stock = stockAt(thing, place_id)

    return stock === undefined ? [] : [{ thing, stock }]
  })
  const isCounted = (thing: Thing): boolean => counted.some((id) => hasId(thing, id))
  const spots = spotsIn(pantry.things, place_id)
  const rowsIn = (one: string) =>
    rows.filter(({ stock }) => {
      const holding = spotsHolding(stock.spot, spots)

      return one === '' ? holding.length === 0 : holding.includes(one)
    })
  const groups = (spots.length === 0 ? [] : ['', ...spots])
    .map((one) => ({ spot: one, rows: rowsIn(one) }))
    .filter((group) => group.rows.length > 0)
  const asked = query['spot']
  const at = Math.max(
    groups.findIndex(({ spot }) => asked !== undefined && isSameSpot(spot, asked)),
    0,
  )
  const shown = groups[at] ?? { spot: '', rows }
  const next = groups[at + 1]
  const goTo = (spot: string) => {
    route(`/pantry/count/${place_id ?? NOWHERE}?spot=${encodeURIComponent(spot)}`, true)
    scrollTo(0, 0)
  }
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
            count: shown.rows.filter(({ thing }) => isCounted(thing)).length,
            total: shown.rows.length,
          })}
        </span>
      </header>
      {groups.length === 0 ? null : (
        <SpotsToCount
          here={here}
          groups={groups.map((group) => ({
            spot: group.spot,
            is_counted: group.rows.every(({ thing }) => isCounted(thing)),
          }))}
          spot={shown.spot}
          onSpot={goTo}
        />
      )}
      {shown.spot === '' ? null : (
        <h2 class="counting-in">
          <Spot big>{shown.spot}</Spot> {howMany(shown.rows.length, say)}
        </h2>
      )}
      {shown.rows.length === 0 ? null : (
        <section class="card">
          <ul class="rows">
            {shown.rows.map(({ thing, stock }) => (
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
      <More
        key={shown.spot}
        here={here}
        pantry={pantry}
        place_id={place_id}
        spot={shown.spot}
        onAdded={count}
      />
      <div class="buttons at-end">
        <a class={next === undefined ? 'button main' : 'button plain'} href="/pantry">
          {say('done')}
        </a>
        {next === undefined ? null : (
          <Button look="main" onClick={() => goTo(next.spot)}>
            {say('next_to_count', { spot: next.spot })}
            <Icon name="next" />
          </Button>
        )}
      </div>
    </div>
  )
}

const SpotsToCount = ({
  here: { say },
  groups,
  spot,
  onSpot,
}: {
  here: Here
  groups: readonly { spot: string; is_counted: boolean }[]
  spot: string
  onSpot: (spot: string) => void
}) => (
  <div class="choose-chips" role="group" aria-label={say('where')}>
    {groups.map(({ spot: one, is_counted }) => {
      const name = one === '' ? say('the_rest') : one

      return (
        <button
          key={nameKey(one)}
          type="button"
          aria-pressed={isSameSpot(one, spot)}
          aria-label={is_counted ? say('is_counted_through', { spot: name }) : undefined}
          onClick={() => onSpot(one)}
        >
          {name}
          {is_counted ? <Icon name="tick" /> : null}
        </button>
      )
    })}
  </div>
)

const WhichPlace = ({ here, pantry }: InCount) => {
  const { say } = here
  const { places, things } = pantry
  const howManyIn = (place_id: string | null): number =>
    things.filter(({ stock }) => stock.some((one) => one.place_id === place_id && isThere(one))).length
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
