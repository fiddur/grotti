import type { Item } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { adderOf } from '@grotti/shared'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { PlacedGroup } from './places.ts'

import { isTicked } from '../copy/shown.ts'
import { momentOf } from '../dates.ts'
import { Icon } from '../icons.tsx'
import { pantryOf } from '../pantry/words.ts'
import { boughtText, figuresIn, figuresOf, isNeeded, reasonsOf } from './figures.ts'
import { createTurns } from './turns.ts'
import { amountOf, isCutOff, isMe, keptBetween, nameOf } from './words.ts'

export type OpenItem = (event: MouseEvent, item_id: string) => void

interface InRow {
  here: Here
  shown: ShownList
  item: Item
  inColumns: boolean
}

const enoughText = ({ say }: Here, needed: string): string =>
  needed === '' ? say('enough_text_plain') : say('enough_text', { amount: needed })

const WhyThere = ({ here, shown, item, inColumns }: InRow) => {
  const { say } = here
  const figures = figuresOf(here, shown, item)
  if (figures !== undefined) {
    const isUnseen = item.enough && figures.home === undefined && figures.bought === undefined
    const text = isUnseen ? enoughText(here, figures.needed) : figuresIn(here, figures)

    return item.enough || !inColumns ? (
      <span class="sub">{text}</span>
    ) : (
      <>
        <span class="sub without-columns">{text}</span>
        <span class="sub with-columns">
          {[figures.reasons, boughtText(here, figures)].filter(Boolean).join(', ')}
        </span>
      </>
    )
  }
  if (!inColumns) return null
  const adder = adderOf(item.added_by, shown.list.fed_by)
  const by_whom = isMe(here, adder) ? say('added_by_you') : say('added_by', { who: nameOf(here, adder) })

  return <span class="sub">{reasonsOf(item).join(', ') || by_whom}</span>
}

const Sub = ({ here, shown, item, inColumns }: InRow) => {
  const { say } = here
  if (item.kept !== null) return <span class="sub">{keptBetween(here, item.kept)}</span>
  if (shown.unsent.has(item.id) && isCutOff(here)) {
    return (
      <span class="sub">
        <Icon name="clock" />
        {say('not_sent_yet')}
      </span>
    )
  }
  const [tick] = item.ticks
  if (tick !== undefined) {
    const when = momentOf(tick.at, here)

    return (
      <span class="sub">
        <span class="one-line">
          {isMe(here, tick.by)
            ? say('ticked_by_you', { when })
            : say('ticked_by', { who: nameOf(here, tick.by), when })}
        </span>
      </span>
    )
  }
  const comment = item.comments.at(-1)
  if (comment !== undefined) {
    return (
      <span class="sub">
        <Icon name="comment" />
        <span class="one-line">
          {nameOf(here, comment.by)}: {comment.text}
        </span>
      </span>
    )
  }

  return <WhyThere here={here} shown={shown} item={item} inColumns={inColumns} />
}

const homeTexts = {
  known: '',
  soft: 'soft',
  not_counted: 'to-count',
}

const Figures = ({ here, shown, item }: { here: Here; shown: ShownList; item: Item }) => {
  const { say } = here
  const figures = figuresOf(here, shown, item)
  const needed = figures?.needed ?? amountOf(here, shown, item.total)
  const home = figures?.home

  return (
    <>
      <span class="figure with-columns">
        {needed === '' ? null : <span class="unseen">{say('column_needed')} </span>}
        {needed}
      </span>
      <span class={`figure with-columns ${home === undefined ? '' : homeTexts[home.is]}`}>
        {home === undefined ? null : <span class="unseen">{say('column_home')} </span>}
        {home?.text}
        {home?.is === 'not_counted' ? (
          <a href={`/pantry/things/${home.thing_id}`}>{say('count_first')}</a>
        ) : null}
      </span>
    </>
  )
}

const Columns = ({ say }: Here) => (
  <div class="figure-heads with-columns" aria-hidden="true">
    <span class="figure">{say('column_needed')}</span>
    <span class="figure">{say('column_home')}</span>
    <span class="how-much">{say('left_to_buy')}</span>
  </div>
)

const Line = ({
  id,
  look,
  place,
  children,
}: {
  id: string
  look: string
  place: string
  children: ComponentChildren
}) => {
  const line = useRef<HTMLLIElement>(null)
  const most = useRef({ width: 0, height: 0 })

  useLayoutEffect(() => {
    const { current: row } = line
    if (row === null) return
    if (row.offsetWidth !== most.current.width) {
      row.style.minHeight = ''
      most.current = { width: row.offsetWidth, height: row.offsetHeight }
    } else if (row.offsetHeight < most.current.height) row.style.minHeight = `${most.current.height}px`
    else most.current.height = row.offsetHeight
  })

  return (
    <li ref={line} id={id} class={`thing${look}`} data-still={place}>
      {children}
    </li>
  )
}

const TickOff = ({ name, isOn, onTurn }: { name: string; isOn: boolean; onTurn: () => void }) => {
  const [turns] = useState(() => createTurns(() => performance.now()))
  turns.shows(isOn)

  return (
    <button
      type="button"
      class="tick-off"
      role="checkbox"
      aria-checked={isOn}
      aria-label={name}
      onPointerDown={turns.press}
      onPointerUp={turns.release}
      onClick={() => {
        if (turns.mayTurn()) onTurn()
      }}
    >
      <span>{isOn ? <Icon name="tick" /> : null}</span>
    </button>
  )
}

const Row = ({
  here,
  shown,
  item,
  inColumns,
  isOpen,
  onOpen,
}: {
  here: Here
  shown: ShownList
  item: Item
  inColumns: boolean
  isOpen: boolean
  onOpen: OpenItem
}) => {
  const { say, live } = here
  const ticked = isTicked(item)
  const isAllThere = item.enough || (ticked && item.to_buy.length === 0)
  const tick = () => {
    const input = { list_id: item.list_id, item_id: item.id }
    void live.make({ operation: ticked ? 'untick_item' : 'tick_item', input })
  }

  return (
    <>
      <TickOff name={say('tick_off', { name: item.name })} isOn={ticked} onTurn={tick} />
      <div class="grow">
        <strong>{item.name}</strong>
        <Sub here={here} shown={shown} item={item} inColumns={inColumns} />
      </div>
      {inColumns
        ? null
        : reasonsOf(item).map((label) => (
            <span key={label} class="chip reason">
              {label}
            </span>
          ))}
      {inColumns && !ticked && !item.enough ? <Figures here={here} shown={shown} item={item} /> : null}
      <span class="how-much">
        {isAllThere && isNeeded(item) && !ticked
          ? null
          : amountOf(here, shown, isAllThere ? item.total : item.to_buy)}
      </span>
      <a
        class="open-it"
        href={`/lists/${item.list_id}/${item.id}`}
        aria-label={item.name}
        aria-current={isOpen ? 'true' : undefined}
        onClick={(event) => onOpen(event, item.id)}
      >
        <Icon name="next" />
      </a>
    </>
  )
}

const Gone = ({ here: { say }, item }: { here: Here; item: Item }) => (
  <>
    <span class="no-tick" />
    <div class="grow">
      <strong>{item.name}</strong>
      <span class="sub">
        <span class="one-line">{say('item_gone')}</span>
      </span>
    </div>
  </>
)

const lookOf = (item: Item, is_gone: boolean, isOpen: boolean): string => {
  if (is_gone) return ' gone'

  return `${isTicked(item) ? ' ticked' : ''}${isOpen ? ' open' : ''}`
}

const titleOf = ({ say }: Here, { kind, name }: PlacedGroup): string | undefined => {
  switch (kind) {
    case 'landed':
      return say('just_added')
    case 'kept':
      return say('needs_a_look')
    case 'section':
      return name
    case 'other':
      return say('other_things')
    case 'enough':
      return say('enough_at_home')
    case 'cart':
      return say('in_the_cart')
    case 'all':
      return undefined
  }
}

export const Rows = ({
  here,
  shown,
  groups,
  open,
  onOpen,
  onClear,
}: {
  here: Here
  shown: ShownList
  groups: readonly PlacedGroup[]
  open: string | undefined
  onOpen: OpenItem
  onClear: () => void
}) => {
  const inColumns = shown.items.some((item) => isNeeded(item))
  const first = groups.find(({ kind }) => kind !== 'enough' && kind !== 'cart')

  return groups.map((group) => {
    const title = titleOf(here, group)

    return (
      <section key={group.id} class={`things ${group.kind}`} aria-label={title ?? here.say('left_to_buy')}>
        {title === undefined ? null : (
          <header data-still={`heading ${group.id}`}>
            <h2>{title}</h2>
            {group.kind === 'cart' ? (
              <div class="buttons">
                {pantryOf(here, shown.list.household_id) === undefined ? null : (
                  <a href={`/lists/${shown.list.id}/put-away`}>{here.say('put_away')}</a>
                )}
                <button type="button" class="as-link" onClick={onClear}>
                  {here.say('clear')}
                </button>
              </div>
            ) : null}
          </header>
        )}
        {inColumns && group === first ? <Columns {...here} /> : null}
        <ul>
          {group.rows.map(({ item, is_gone }) => {
            const isOpen = item.id === open || item.also_ids.some((id) => id === open)

            return (
              <Line
                key={item.id}
                id={`thing-${item.id}`}
                look={lookOf(item, is_gone, isOpen)}
                place={`${group.id} ${item.id}`}
              >
                {is_gone ? (
                  <Gone here={here} item={item} />
                ) : (
                  <Row
                    here={here}
                    shown={shown}
                    item={item}
                    inColumns={inColumns}
                    isOpen={isOpen}
                    onOpen={onOpen}
                  />
                )}
              </Line>
            )
          })}
        </ul>
      </section>
    )
  })
}
