import type { Item } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { isTicked } from '../copy/shown.ts'
import { Icon } from '../icons.tsx'
import { isPutOff } from './later.ts'
import { createTurns } from './turns.ts'

const Turning = ({
  here: { say, live },
  item: { id: item_id, list_id, name },
  isAway,
  isAmongThem,
}: {
  here: Here
  item: Item
  isAway: boolean
  isAmongThem: boolean
}) => {
  const [turns] = useState(() => createTurns(() => performance.now()))
  turns.shows(isAway)
  const [what, named] = isAmongThem
    ? (['get_now', 'get_now_named'] as const)
    : (['next_time_undo', 'next_time_undo_named'] as const)

  return (
    <button
      type="button"
      class={`next-time${isAway ? ' takes-back' : ''}`}
      aria-label={say(isAway ? named : 'next_time_named', { name })}
      onPointerDown={turns.press}
      onPointerUp={turns.release}
      onClick={() => {
        if (!turns.mayTurn()) return
        void live.make({
          operation: isAway ? 'bring_back_item' : 'put_off_item',
          input: { list_id, item_id },
        })
      }}
    >
      <span class="pill">
        {isAway ? (
          say(what)
        ) : (
          <>
            <Icon name="later" />
            <span class="wide-only">{say('next_time')}</span>
          </>
        )}
      </span>
    </button>
  )
}

export const NextTime = ({
  here,
  item,
  began_at,
  isAmongThem,
}: {
  here: Here
  item: Item
  began_at: string
  isAmongThem: boolean
}) =>
  isTicked(item) || item.enough || item.kept !== null ? (
    <span class="next-time" />
  ) : (
    <Turning here={here} item={item} isAway={isPutOff(item, began_at)} isAmongThem={isAmongThem} />
  )
