import type { Say, WrittenItem } from '@grotti/shared'
import type { ComponentChildren, RefObject } from 'preact'

import { addUp, hasId, readItem } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Known } from './suggestions.ts'

import { newId } from '../copy/new-id.ts'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { isPhone } from './size.ts'
import { itemOf, keyAmong, toldApart, useMatching, useOften } from './suggestions.ts'
import { amountOf } from './words.ts'

const howOften = (days: number, say: Say): string => {
  const weeks = Math.round(days / 7)
  if (days < 1.5) return say('every_day')
  if (days < 2.5) return say('every_other_day')
  if (days < 5) return say('every_days', { count: Math.round(days) })
  if (weeks < 2) return say('every_week')

  return weeks === 2 ? say('every_other_week') : say('every_weeks', { count: weeks })
}

const howAtHome = (
  here: Here,
  shown: ShownList,
  { level, at_home }: Pick<Known, 'level' | 'at_home'>,
): string[] => {
  if (at_home.length > 0) return [here.say('at_home', { amount: amountOf(here, shown, at_home) })]
  if (level === 'out') return [here.say('not_at_home')]

  return level === 'plenty' ? [here.say('plenty_at_home')] : []
}

const aboutOften = (here: Here, shown: ShownList, known: Known): string =>
  [
    ...(known.bought_every_days === null ? [] : [howOften(known.bought_every_days, here.say)]),
    ...howAtHome(here, shown, known),
  ].join(', ')

const aboutMatch = (here: Here, shown: ShownList, known: Known, { amount, unit }: WrittenItem): string => {
  const { say } = here
  const item = itemOf(shown.items, known)
  if (item === undefined) {
    return aboutOften(here, shown, known) || say(known.is_from_ica === true ? 'ica_goods' : 'bought_before')
  }
  const has = amountOf(here, shown, item.total)
  if (has === '') return say('on_list_already')
  if (amount === null) return say('on_list_with', { amount: has })
  const total = amountOf(here, shown, addUp([...item.total, { amount, unit }], null))

  return say('on_list_becomes', { amount: has, total })
}

const Offer = ({
  name,
  still,
  about,
  amount,
  unseen = '',
  isAdded = false,
  hasRoom = false,
  onAdd,
}: {
  name: string
  still: string
  about: string
  amount: string
  unseen?: string
  isAdded?: boolean
  hasRoom?: boolean
  onAdd: () => void
}) => (
  <li data-still={`offer ${still}`} data-room={hasRoom ? '' : undefined}>
    <button
      type="button"
      class="row"
      aria-disabled={isAdded || undefined}
      onClick={() => {
        if (!isAdded) onAdd()
      }}
    >
      <Icon name={isAdded ? 'tick' : 'plus'} />
      <span class="grow">
        <strong>{name}</strong>
        {about === '' ? null : <small>{about}</small>}
        {unseen === '' ? null : <span class="unseen">{unseen}</span>}
      </span>
      {amount === '' ? null : <span class="chip warning">+ {amount}</span>}
    </button>
  </li>
)

const Offers = ({
  here,
  shown,
  written,
  onAdd,
}: {
  here: Here
  shown: ShownList
  written: WrittenItem
  onAdd: (item: WrittenItem, thing_id?: string | null) => void
}) => {
  const { same, others } = useMatching(here, shown, written)
  const all = same === undefined ? others : [same, ...others]
  const amount =
    written.amount === null ? '' : amountOf(here, shown, [{ amount: written.amount, unit: written.unit }])
  const offer = (known: Known) => ({
    name: known.name,
    about: [...toldApart(all, known), aboutMatch(here, shown, known, written)].join(', '),
    amount,
    onAdd: () => onAdd({ ...written, name: known.name }, known.thing_id),
  })
  const as_written =
    same === undefined
      ? {
          name: here.say('quoted', { text: written.name }),
          about: here.say('add_as_written'),
          amount,
          onAdd: () => onAdd(written),
        }
      : offer(same)

  return (
    <ul class="rows offers" aria-label={here.say('suggestions')}>
      <Offer key="as written" still="as written" hasRoom {...as_written} />
      {others.map((known) => (
        <Offer key={keyAmong(others, known)} still={keyAmong(others, known)} hasRoom {...offer(known)} />
      ))}
    </ul>
  )
}

const Often = ({
  here,
  shown,
  isHidden,
  onAdd,
}: {
  here: Here
  shown: ShownList
  isHidden: boolean
  onAdd: (item: WrittenItem, thing_id: string | null) => void
}) => {
  const often = useOften(here, shown)
  if (often.length === 0) return null
  const all = often.map(({ known }) => known)

  return (
    <section class="often" hidden={isHidden}>
      <h2>{here.say('often_bought')}</h2>
      <ul class="rows offers">
        {often.map(({ known, is_on_list }) => (
          <Offer
            key={keyAmong(all, known)}
            still={keyAmong(all, known)}
            name={known.name}
            about={[...toldApart(all, known), aboutOften(here, shown, known)]
              .filter((text) => text !== '')
              .join(', ')}
            unseen={is_on_list ? here.say('on_list_already') : ''}
            amount=""
            isAdded={is_on_list}
            onAdd={() => onAdd({ name: known.name, amount: null, unit: null }, known.thing_id)}
          />
        ))}
      </ul>
    </section>
  )
}

export const Add = ({
  here,
  shown,
  field,
  section,
  isAdding,
  isEmpty,
  onStart,
  onAdded,
  children,
}: {
  here: Here
  shown: ShownList
  field: RefObject<HTMLInputElement>
  section: RefObject<HTMLElement>
  isAdding: boolean
  isEmpty: boolean
  onStart: () => void
  onAdded: (id: string) => void
  children: ComponentChildren
}) => {
  const { say, live } = here
  const [text, setText] = useState('')
  const [isPicking, setPicking] = useState(false)
  const [added, setAdded] = useState<{ id: string; name: string }>()
  const written = readItem(text)
  const isWritten = written.name !== ''
  const isOnList = added !== undefined && shown.items.some((item) => hasId(item, added.id))

  const add = ({ name, amount, unit }: WrittenItem, thing_id?: string | null) => {
    if (name === '') return
    const id = newId()
    void live.make({
      operation: 'add_items',
      input: {
        list_id: shown.list.id,
        items: [
          {
            id,
            name,
            ...(amount === null ? {} : { amount }),
            ...(amount === null || unit === null ? {} : { unit }),
            ...(thing_id === null || thing_id === undefined ? {} : { thing_id }),
          },
        ],
      },
    })
    setText('')
    setAdded({ id, name })
    onAdded(id)
    field.current?.focus()
  }

  return (
    <section class="add" ref={section}>
      <form
        data-still="add or shop"
        onSubmit={(event) => {
          event.preventDefault()
          add(written)
        }}
      >
        <label for="add-field">{say('add_to_list')}</label>
        <div class="beside">
          <Icon name="plus" />
          <input
            id="add-field"
            ref={field}
            value={text}
            placeholder={say(isPhone() && !isAdding ? 'add' : 'add_example')}
            maxLength={200}
            autocomplete="off"
            enterkeyhint="done"
            onFocus={onStart}
            onInput={({ currentTarget }) => {
              setText(currentTarget.value)
              setAdded(undefined)
              setPicking(false)
            }}
          />
          <Button look={isAdding ? 'main' : 'plain'} type="submit" icon="plus">
            {say('add')}
          </Button>
          {children}
        </div>
      </form>
      <p class="hint" aria-live="polite">
        {isOnList
          ? say('added_now', { name: added.name })
          : isWritten || added !== undefined
            ? null
            : say('add_hint')}
      </p>
      {isWritten ? <Offers here={here} shown={shown} written={written} onAdd={add} /> : null}
      {isAdding || isEmpty || isPicking ? (
        <Often
          here={here}
          shown={shown}
          isHidden={isWritten}
          onAdd={(item, thing_id) => {
            setPicking(true)
            add(item, thing_id)
          }}
        />
      ) : null}
    </section>
  )
}
