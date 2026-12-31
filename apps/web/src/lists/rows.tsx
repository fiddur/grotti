import type { Item, Label, Tick } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { adderOf, labelsOf, labelsOn, sectionsOn } from '@grotti/shared'
import { Fragment } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { PlacedGroup } from './places.ts'

import { isLeft, isTicked } from '../copy/shown.ts'
import { momentOf, shortMomentOf } from '../dates.ts'
import { Icon } from '../icons.tsx'
import { pantryOf } from '../pantry/words.ts'
import { boughtText, figuresIn, figuresOf, isNeeded, reasonsOf } from './figures.ts'
import { isForNextTime, isPutOff, lastPutOff } from './later.ts'
import { NextTime } from './next-time.tsx'
import { isOutOfTheWay } from './places.ts'
import { Select, TickOff } from './tick-off.tsx'
import { amountOf, isCutOff, isMe, keptBetween, nameOf, whoIs } from './words.ts'

export interface Opening {
  isOpen: (item: Item) => boolean
  onLink: (event: MouseEvent, item_id: string) => void
  onHold: (item_id: string) => void
}

export interface Selecting {
  isSelected: (item: Item) => boolean
  onSelect: (item: Item) => void
}

interface InRow {
  here: Here
  shown: ShownList
  item: Item
  inColumns: boolean
  began_at: string | undefined
}

const enoughText = ({ say }: Here, needed: string): string =>
  needed === '' ? say('enough_text_plain') : say('enough_text', { amount: needed })

const WhyThere = ({ here, shown, item, inColumns }: Omit<InRow, 'began_at'>) => {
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

interface InRoom {
  tight: string
  roomy: string
}

const Fitting = ({ tight, roomy }: InRoom) => (
  <span class="sub">
    <span class="one-line tight">{tight}</span>
    <span class="one-line roomy">{roomy}</span>
  </span>
)

const putOffText = (here: Here, item: Item, { by, at }: Tick, began_at: string): InRoom => {
  const { say } = here
  const [when, shortly] = [momentOf(at, here), shortMomentOf(at, here)]
  if (isMe(here, by)) {
    return isPutOff(item, began_at)
      ? { tight: say('next_time'), roomy: say('next_time') }
      : {
          tight: say('next_time_by', { who: whoIs(here, by), when: shortly }),
          roomy: say('put_off_by_you', { when }),
        }
  }
  const who = nameOf(here, by)

  return { tight: say('next_time_by', { who, when: shortly }), roomy: say('put_off_by', { who, when }) }
}

const tickedText = (here: Here, { by, at }: Tick): InRoom => {
  const { say } = here
  const when = momentOf(at, here)

  return {
    tight: say('who_when', { who: whoIs(here, by), when: shortMomentOf(at, here) }),
    roomy: isMe(here, by)
      ? say('ticked_by_you', { when })
      : say('ticked_by', { who: nameOf(here, by), when }),
  }
}

const Sub = ({ here, shown, item, inColumns, began_at }: InRow) => {
  const { say } = here
  if (item.kept !== null) return <span class="sub">{keptBetween(here, item.kept)}</span>
  const put_off = lastPutOff(item)
  if (began_at !== undefined && put_off !== undefined && !isTicked(item)) {
    return <Fitting {...putOffText(here, item, put_off, began_at)} />
  }
  if (shown.unsent.has(item.id) && isCutOff(here)) {
    return (
      <span class="sub">
        <Icon name="clock" />
        {say('not_sent_yet')}
      </span>
    )
  }
  const [tick] = item.ticks
  if (tick !== undefined) return <Fitting {...tickedText(here, tick)} />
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

const labelsShown = ({ lang }: Here, { list, labels }: ShownList, item: Item): Label[] =>
  labelsOf(item, labelsOn(list, labels, lang))

const Tags = ({ labels }: { labels: readonly Label[] }) =>
  labels.map(({ id, name, emoji }) =>
    emoji === null ? (
      <span key={id} class="label-tag">
        {name}
      </span>
    ) : null,
  )

const Emojis = ({ labels }: { labels: readonly Label[] }) =>
  labels.map(({ id, name, emoji }) =>
    emoji === null ? null : (
      <Fragment key={id}>
        {' '}
        <span class="label-emoji" role="img" aria-label={name}>
          {emoji}
        </span>
      </Fragment>
    ),
  )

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

type Place = 'planned' | 'shopped' | 'left_for_later'

const Reasons = ({ item }: { item: Item }) =>
  reasonsOf(item).map((label) => (
    <span key={label} class="chip reason">
      {label}
    </span>
  ))

const Planned = ({ here: { say, lang }, shown: { list, sections }, item }: Omit<InRow, 'inColumns'>) => (
  <>
    {isForNextTime(item, list) && !item.enough ? (
      <span class="chip for-next-time">
        <Icon name="later" />
        {say('next_time')}
      </span>
    ) : null}
    {list.household_id === null ? null : (
      <span class="in-section">
        {sectionsOn(list, sections, lang).find(({ id }) => id === item.section_id)?.name ?? say('no_section')}
      </span>
    )}
  </>
)

const HowMuch = ({ here, shown, item }: Pick<InRow, 'here' | 'shown' | 'item'>) => {
  const ticked = isTicked(item)
  const isAllThere = item.enough || (ticked && item.to_buy.length === 0)

  return (
    <span class="how-much">
      {isAllThere && isNeeded(item) && !ticked
        ? null
        : amountOf(here, shown, isAllThere ? item.total : item.to_buy)}
    </span>
  )
}

const Row = ({
  here,
  shown,
  item,
  inColumns,
  began_at,
  place,
  opening: { isOpen, onLink, onHold },
  selecting: { isSelected, onSelect },
}: InRow & { place: Place; opening: Opening; selecting: Selecting }) => {
  const { say, live } = here
  const ticked = isTicked(item)
  const labels = labelsShown(here, shown, item)
  const tick = () => {
    const input = { list_id: item.list_id, item_id: item.id }
    void live.make({ operation: ticked ? 'untick_item' : 'tick_item', input })
  }

  return (
    <>
      {place === 'planned' ? (
        <Select
          name={say('select_item', { name: item.name })}
          isOn={isSelected(item)}
          onTurn={() => onSelect(item)}
        />
      ) : (
        <TickOff
          name={say('tick_off', { name: item.name })}
          isOn={ticked}
          onTurn={tick}
          onHold={() => onHold(item.id)}
        />
      )}
      <div class="grow">
        <span class="name-line">
          <strong>{item.name}</strong>
          <Emojis labels={labels} />
        </span>
        {place === 'left_for_later' ? null : (
          <div class="second-line">
            <Tags labels={labels} />
            <Sub here={here} shown={shown} item={item} inColumns={inColumns} began_at={began_at} />
          </div>
        )}
      </div>
      {inColumns ? null : <Reasons item={item} />}
      {place === 'planned' ? <Planned here={here} shown={shown} item={item} began_at={began_at} /> : null}
      {inColumns && !ticked && !item.enough ? <Figures here={here} shown={shown} item={item} /> : null}
      <HowMuch here={here} shown={shown} item={item} />
      {began_at === undefined ? null : (
        <NextTime here={here} item={item} began_at={began_at} isAmongThem={place === 'left_for_later'} />
      )}
      <a
        class="open-it"
        href={`/lists/${item.list_id}/${item.id}`}
        aria-label={item.name}
        aria-current={isOpen(item) ? 'true' : undefined}
        onClick={(event) => onLink(event, item.id)}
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

const lookOf = (
  item: Item,
  is_gone: boolean,
  isLeaving: boolean,
  isOpen: boolean,
  isSelected: boolean,
  began_at: string | undefined,
): string => {
  const leaves = isLeaving ? ' leaving' : ''
  if (is_gone) return ` gone${leaves}`
  const isAway = began_at !== undefined && isPutOff(item, began_at)

  return `${isTicked(item) ? ' ticked' : ''}${isAway ? ' away' : ''}${isOpen ? ' open' : ''}${isSelected ? ' selected' : ''}${leaves}`
}

const howMany = ({ rows }: PlacedGroup): number => rows.filter(({ is_gone }) => !is_gone).length

const titleOf = ({ say }: Here, group: PlacedGroup, began_at: string | undefined): string | undefined => {
  switch (group.kind) {
    case 'landed':
      return say('just_added')
    case 'kept':
      return say('needs_a_look')
    case 'section':
      return group.name
    case 'other':
      return say('no_section')
    case 'enough':
      return say('enough_at_home')
    case 'later':
      return say('next_time_count', { count: howMany(group) })
    case 'cart':
      return say(began_at === undefined ? 'ticked_off_count' : 'in_the_cart_count', { count: howMany(group) })
    case 'all':
      return undefined
  }
}

const leftIn = ({ rows }: PlacedGroup, began_at: string): number =>
  rows.filter(({ item, is_gone }) => !is_gone && isLeft(item) && !isPutOff(item, began_at)).length

const isPartOfStore = ({ kind }: PlacedGroup): boolean => kind === 'section' || kind === 'other'

const Heading = ({
  here,
  group,
  title,
  began_at,
  children,
}: {
  here: Here
  group: PlacedGroup
  title: string
  began_at: string | undefined
  children: ComponentChildren
}) =>
  began_at !== undefined && isPartOfStore(group) ? (
    <header class="part-of-store">
      <h2>{here.say('section_count', { name: title, count: leftIn(group, began_at) })}</h2>
    </header>
  ) : (
    <header data-still={`heading ${group.id}`}>
      <h2>{title}</h2>
      {children}
    </header>
  )

interface InGroup {
  here: Here
  shown: ShownList
  group: PlacedGroup
  began_at: string | undefined
  inColumns: boolean
  leaving: ReadonlySet<string>
  opening: Opening
  selecting: Selecting
}

const Lines = ({ here, group, leaving, opening, selecting, ...others }: InGroup) => {
  const { began_at } = others
  const isSelected = (item: Item) => began_at === undefined && selecting.isSelected(item)
  const place = began_at === undefined ? 'planned' : group.kind === 'later' ? 'left_for_later' : 'shopped'

  return (
    <ul>
      {group.rows.map(({ item, is_gone }) => (
        <Line
          key={item.id}
          id={`thing-${item.id}`}
          look={lookOf(item, is_gone, leaving.has(item.id), opening.isOpen(item), isSelected(item), began_at)}
          place={`${group.id} ${item.id}`}
        >
          {is_gone ? (
            <Gone here={here} item={item} />
          ) : (
            <Row {...others} here={here} item={item} place={place} opening={opening} selecting={selecting} />
          )}
        </Line>
      ))}
    </ul>
  )
}

const Later = ({ title, ...all }: InGroup & { title: string }) => {
  const [isUnfolded, setUnfolded] = useState(false)
  const names = all.group.rows.filter(({ is_gone }) => !is_gone).map(({ item }) => item.name)

  return (
    <section class="things later" aria-label={title}>
      <div>
        <button
          type="button"
          class="fold"
          aria-expanded={isUnfolded}
          data-still="heading later"
          onClick={() => setUnfolded(!isUnfolded)}
        >
          <Icon name="later" />
          <span class="grow">
            <strong>{title}</strong>
            {isUnfolded ? null : <span class="one-line">{names.join(', ')}</span>}
          </span>
          <Icon name="down" />
        </button>
        {isUnfolded ? <Lines {...all} /> : null}
      </div>
    </section>
  )
}

const CartLinks = ({ here, shown, onClear }: { here: Here; shown: ShownList; onClear: () => void }) => (
  <div class="buttons">
    {pantryOf(here, shown.list.household_id) === undefined ? null : (
      <a href={`/lists/${shown.list.id}/put-away`}>{here.say('put_away')}</a>
    )}
    <button type="button" class="as-link" onClick={onClear}>
      {here.say('clear')}
    </button>
  </div>
)

export const Rows = ({
  here,
  shown,
  groups,
  leaving,
  began_at,
  hasLinks,
  opening,
  selecting,
  onClear,
}: {
  here: Here
  shown: ShownList
  groups: readonly PlacedGroup[]
  leaving: ReadonlySet<string>
  began_at: string | undefined
  hasLinks: boolean
  opening: Opening
  selecting: Selecting
  onClear: () => void
}) => {
  const inColumns = began_at === undefined && shown.items.some((item) => isNeeded(item))
  const first = groups.find((group) => !isOutOfTheWay(group))

  return groups.map((group) => {
    const title = titleOf(here, group, began_at)
    const all = { here, shown, group, began_at, inColumns, leaving, opening, selecting }
    if (group.kind === 'later' && title !== undefined) return <Later key={group.id} title={title} {...all} />

    return (
      <section key={group.id} class={`things ${group.kind}`} aria-label={title ?? here.say('left_to_buy')}>
        {title === undefined ? null : (
          <Heading here={here} group={group} title={title} began_at={began_at}>
            {group.kind === 'cart' && hasLinks ? (
              <CartLinks here={here} shown={shown} onClear={onClear} />
            ) : null}
          </Heading>
        )}
        {inColumns && group === first ? <Columns {...here} /> : null}
        <Lines {...all} />
      </section>
    )
  })
}
