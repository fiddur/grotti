import type { Item, Quantity } from '@grotti/shared'

import { hasId, isThere, spotIn, spotsIn } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useEffect, useId, useMemo, useState } from 'preact/hooks'

import type { ShownList, ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { newId } from '../copy/new-id.ts'
import { clearable, thingFor } from '../copy/shown.ts'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useInOrder, useKeys } from '../keys.ts'
import { selectedIn } from '../lists/selecting.ts'
import { amountOf } from '../lists/words.ts'
import { Page, useTitle } from '../page.tsx'
import { placeOptions } from './add.tsx'
import { readAmounts } from './amounts.ts'
import { NOT_KEPT, NOWHERE, puttingAway, whereItGoes } from './putting.ts'
import { SpotButton } from './spots.tsx'
import { howMuch, isAtHome, levelName, pantryOf, placeName } from './words.ts'

interface Chosen {
  text?: string
  place?: string
  spot?: string | undefined
}

interface InPutAway {
  here: Here
  shown: ShownList
  pantry: ShownPantry
}

interface Going {
  item: Item
  place: string
  spot: string | undefined
  text: string
  quantities: Quantity[] | undefined
}

const goingOf = (
  { here, shown }: InPutAway,
  { item, usual }: { item: Item; usual: string },
  chosen: Chosen,
): Going => {
  const wanted = item.to_buy.length > 0 ? item.to_buy : item.total
  const bought = amountOf(here, shown, wanted)
  const text = chosen.text ?? bought

  return {
    item,
    place: chosen.place ?? usual,
    spot: chosen.spot,
    text,
    quantities: text.trim() === bought ? wanted : readAmounts(text),
  }
}

const chosenFor = (chosen: Readonly<Record<string, Chosen>>, item: Item): Chosen =>
  Object.entries(chosen)
    .filter(([id]) => hasId(item, id))
    .reduce<Chosen>((both, [, one]) => ({ ...both, ...one }), {})

const About = ({ here, shown, pantry, going: { item, place, text } }: InPutAway & { going: Going }) => {
  const { say } = here
  const thing = thingFor(pantry.things, item)
  const there = thing?.stock.find((one) => (one.place_id ?? NOWHERE) === place && isThere(one))
  const isFromRecipe = item.parts.some(({ kind }) => kind !== 'added' && kind !== 'total')
  const needed = amountOf(here, shown, item.total)
  const about = [
    ...(needed !== '' && (isFromRecipe || needed !== text.trim()) ? [say('needed', { amount: needed })] : []),
    ...(there === undefined
      ? []
      : [
          isAtHome(there)
            ? say('there_already', { amount: howMuch(here, pantry.household_id, there) })
            : levelName(there.level, say),
        ]),
    ...(thing === undefined && place !== NOT_KEPT ? [say('new_in_pantry')] : []),
  ]

  return about.length === 0 ? null : <small>{about.join('. ')}</small>
}

const Row = ({
  going,
  isWrong,
  onChoose,
  ...all
}: InPutAway & { going: Going; isWrong: boolean; onChoose: (chosen: Chosen) => void }) => {
  const { here, pantry } = all
  const { say } = here
  const { item, place, spot, text } = going
  const problem = useId()
  const isKept = place !== NOT_KEPT
  const spots = isKept && place !== NOWHERE ? spotsIn(pantry.things, place) : []
  const thing = thingFor(pantry.things, item)

  return (
    <li class="to-put" data-still={`put ${item.id}`}>
      <div class="grow">
        <strong>{item.name}</strong>
        <About {...all} going={going} />
      </div>
      <input
        class="bought"
        aria-label={say('amount_of', { name: item.name })}
        aria-invalid={isWrong || undefined}
        aria-describedby={isWrong ? problem : undefined}
        value={text}
        placeholder={say('amount')}
        disabled={!isKept}
        autocomplete="off"
        maxLength={80}
        onInput={({ currentTarget }) => onChoose({ text: currentTarget.value })}
      />
      <select
        class={isKept ? 'goes-in' : undefined}
        aria-label={say('where_to_put', { name: item.name })}
        value={place}
        onChange={({ currentTarget }) => onChoose({ place: currentTarget.value, spot: undefined })}
      >
        {[...placeOptions(pantry, here), { value: NOT_KEPT, label: say('not_in_pantry') }].map(
          ({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ),
        )}
      </select>
      {spots.length === 0 ? null : (
        <SpotButton
          here={here}
          name={item.name}
          place={placeName(pantry, place, say)}
          spots={spots}
          spot={spot ?? (thing === undefined ? '' : spotIn(thing, place))}
          onChosen={(one) => onChoose({ spot: one })}
        />
      )}
      {isWrong ? (
        <div id={problem} class="wrong">
          <Problem>{say('amount_wrong')}</Problem>
        </div>
      ) : null}
    </li>
  )
}

const Putting = ({ selected_ids, ...all }: InPutAway & { selected_ids: string | undefined }) => {
  const { here, shown, pantry } = all
  const { say, live } = here
  const { list } = shown
  const { route } = useLocation()
  const [chosen, setChosen] = useState<Readonly<Record<string, Chosen>>>({})
  const [isChecked, setChecked] = useState(false)
  const keyOf = useKeys()
  const items = useInOrder(
    useMemo(
      () =>
        selected_ids === undefined
          ? clearable(shown.items)
          : selectedIn(shown.items, selected_ids.split(',')),
      [shown.items, selected_ids],
    ),
  )
  const usual = useMemo(() => {
    const goes = whereItGoes(pantry)

    return items.map((item) => ({ item, usual: goes(item) }))
  }, [items, pantry])
  const rows = usual.map((one) => goingOf(all, one, chosenFor(chosen, one.item)))
  const isWrong = ({ place, quantities }: Going) => place !== NOT_KEPT && quantities === undefined
  const kept = rows.filter(({ place }) => place !== NOT_KEPT).length
  const back = `/lists/${list.id}`
  useTitle(say('put_away'))

  const putAll = async () => {
    setChecked(true)
    if (rows.some(isWrong)) return
    const going = rows.map((row) => ({ ...row, quantities: row.quantities ?? [] }))
    await live.make(...puttingAway(pantry, list.id, going, newId))
    route(back, true)
  }
  const justClear = async () => {
    await live.make({
      operation: 'clear_ticked',
      input: { list_id: list.id, item_ids: items.map(({ id }) => id) },
    })
    route(back, true)
  }

  return (
    <div class="put-away-page">
      <header class="page-head with-back">
        <a
          class="round"
          href={selected_ids === undefined ? back : `${back}?selected=${selected_ids}`}
          aria-label={say('back_to_list')}
        >
          <Icon name="back" />
        </a>
        <div>
          <h1 tabIndex={-1}>{say('put_away')}</h1>
          <p class="soft">
            {items.length === 0
              ? say(selected_ids === undefined ? 'put_away_nothing' : 'put_away_gone', { list: list.name })
              : say('put_away_text', {
                  count: items.length,
                  list: list.name,
                })}
          </p>
        </div>
      </header>
      {items.length === 0 ? (
        <div class="buttons">
          <a class="button plain" href={back}>
            {say('back_to_list')}
          </a>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void putAll()
          }}
        >
          <ul class="rows card">
            {rows.map((going) => (
              <Row
                key={keyOf(going.item)}
                {...all}
                going={going}
                isWrong={isChecked && isWrong(going)}
                onChoose={(change) =>
                  setChosen((before) => ({
                    ...Object.fromEntries(Object.entries(before).filter(([id]) => !hasId(going.item, id))),
                    [going.item.id]: { ...chosenFor(before, going.item), ...change },
                  }))
                }
              />
            ))}
          </ul>
          <div class="buttons at-end" data-still="put away">
            {selected_ids === undefined ? (
              <Button onClick={() => void justClear()}>{say('just_clear')}</Button>
            ) : null}
            <Button look="main" type="submit">
              {kept === 0 ? say('take_off_list') : say('put_in', { count: kept })}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

export const PutAwayPage = ({ here, params: { id } }: { here: Here; params: { id?: string } }) => {
  const { say, lists, live, contact, copy } = here
  const { query } = useLocation()
  const shown = lists.find(({ list }) => list.id === id)
  const pantry = pantryOf(here, shown?.list.household_id)

  useEffect(() => {
    if (id === undefined) return undefined
    live.watch(id)

    return () => live.watch(null)
  }, [id])

  if (shown !== undefined && pantry !== undefined) {
    return (
      <Putting key={shown.list.id} here={here} shown={shown} pantry={pantry} selected_ids={query['items']} />
    )
  }
  if (contact === 'asking' || (copy.read_by === null && contact === 'good')) {
    return <p class="soft">{say('waiting')}</p>
  }

  return shown === undefined ? (
    <Page title={say('list_gone')} text={say('list_gone_text')}>
      <p>
        <a href="/">{say('back_to_lists')}</a>
      </p>
    </Page>
  ) : (
    <Page title={say('put_away')} text={say('put_away_not_here')}>
      <p>
        <a href={`/lists/${shown.list.id}`}>{say('back_to_list')}</a>
      </p>
    </Page>
  )
}
