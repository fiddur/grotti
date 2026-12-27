import type { Item } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Group } from './groups.ts'

import { isTicked } from '../copy/shown.ts'
import { momentOf } from '../dates.ts'
import { Icon } from '../icons.tsx'
import { pantryOf } from '../pantry/words.ts'
import { groupsOf } from './groups.ts'
import { amountOf, isCutOff, isMe, keptBetween } from './words.ts'

export type OpenItem = (event: MouseEvent, item_id: string) => void

const Sub = ({ here, shown, item }: { here: Here; shown: ShownList; item: Item }) => {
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
        {isMe(here, tick.by) ? say('ticked_by_you', { when }) : say('ticked_by', { who: tick.by.name, when })}
      </span>
    )
  }
  const comment = item.comments.at(-1)
  if (comment !== undefined) {
    return (
      <span class="sub">
        <Icon name="comment" />
        <span class="one-line">
          {comment.by.name}: {comment.text}
        </span>
      </span>
    )
  }
  if (!item.enough) return null
  const amount = amountOf(here, shown, item.total)

  return <span class="sub">{amount === '' ? say('enough_text_plain') : say('enough_text', { amount })}</span>
}

const reasonsOf = ({ parts }: Item): string[] => [...new Set(parts.flatMap(({ label }) => label ?? []))]

const focusAgain = (item_id: string) => {
  if (document.activeElement !== document.body) return
  document.querySelector<HTMLElement>(`#thing-${item_id} .tick-off`)?.focus({ preventScroll: true })
}

const Row = ({
  here,
  shown,
  item,
  isOpen,
  onOpen,
}: {
  here: Here
  shown: ShownList
  item: Item
  isOpen: boolean
  onOpen: OpenItem
}) => {
  const { say, live } = here
  const ticked = isTicked(item)
  const tick = async () => {
    const input = { list_id: item.list_id, item_id: item.id }
    await live.make({ operation: ticked ? 'untick_item' : 'tick_item', input })
    setTimeout(() => focusAgain(item.id))
  }

  return (
    <li id={`thing-${item.id}`} class={`thing${ticked ? ' ticked' : ''}${isOpen ? ' open' : ''}`}>
      <button
        type="button"
        class="tick-off"
        role="checkbox"
        aria-checked={ticked}
        aria-label={say('tick_off', { name: item.name })}
        onClick={() => void tick()}
      >
        <span>{ticked ? <Icon name="tick" /> : null}</span>
      </button>
      <div class="grow">
        <strong>{item.name}</strong>
        <Sub here={here} shown={shown} item={item} />
      </div>
      {reasonsOf(item).map((label) => (
        <span key={label} class="chip reason">
          {label}
        </span>
      ))}
      <span class="how-much">{amountOf(here, shown, ticked || item.enough ? item.total : item.to_buy)}</span>
      <a
        class="open-it"
        href={`/lists/${item.list_id}/${item.id}`}
        aria-label={item.name}
        aria-current={isOpen ? 'true' : undefined}
        onClick={(event) => onOpen(event, item.id)}
      >
        <Icon name="next" />
      </a>
    </li>
  )
}

const titleOf = ({ say }: Here, { kind, name }: Group): string | undefined => {
  switch (kind) {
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
  open,
  onOpen,
  onClear,
}: {
  here: Here
  shown: ShownList
  open: string | undefined
  onOpen: OpenItem
  onClear: () => void
}) => (
  <>
    {groupsOf(shown, here.lang).map((group) => {
      const title = titleOf(here, group)

      return (
        <section key={group.id} class={`things ${group.kind}`} aria-label={title ?? here.say('left_to_buy')}>
          {title === undefined ? null : (
            <header>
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
          <ul>
            {group.items.map((item) => (
              <Row
                key={item.id}
                here={here}
                shown={shown}
                item={item}
                isOpen={item.id === open || item.also_ids.some((id) => id === open)}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      )
    })}
  </>
)
