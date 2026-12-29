import type { ListSummary } from '@grotti/shared'

import { useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { clearable, isLeft } from '../copy/shown.ts'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { pantryOf } from '../pantry/words.ts'
import { isForNextTime } from './later.ts'

export const useCartCard = (
  shown: ShownList,
  began_at: string | undefined,
  hasCart: boolean,
  isWorthIt: (when: 'opened' | 'done') => boolean,
): { told: ShownList | undefined; close: () => void } => {
  const last = useRef(shown)
  const decided = useRef<{ began_at: string | undefined; is: boolean }>()
  const [, look] = useState(0)
  if (decided.current === undefined || decided.current.began_at !== began_at) {
    const when = decided.current === undefined ? 'opened' : 'done'
    decided.current = { began_at, is: began_at === undefined && isWorthIt(when) }
  }
  if (!hasCart) decided.current = { began_at, is: false }
  if (clearable(shown.items).length > 0) last.current = shown

  return {
    told: decided.current.is ? last.current : undefined,
    close: () => {
      decided.current = { began_at, is: false }
      look((times) => times + 1)
    },
  }
}

export const whatIsLeft = (
  { say }: Here,
  { items }: Pick<ShownList, 'items'>,
  isLater: (item: ShownList['items'][number]) => boolean,
): string => {
  const left = items.filter(isLeft)
  const later = left.filter(isLater).length
  const others = left.length - later
  if (left.length === 0) return say('all_in_cart')

  return [
    ...(later === 0 ? [] : [say('things_for_next_time', { count: later })]),
    ...(others === 0 ? [] : [say('things_left', { count: others })]),
  ].join(' ')
}

const roomFor = ({ say }: Here, { items }: ShownList): string => {
  const count = Math.max(items.filter(isLeft).length, 1)

  return `${say('things_for_next_time', { count })} ${say('things_left', { count })}`
}

const putAwayAt = ({ id }: ListSummary): string => `/lists/${id}/put-away`

export const CartCard = ({
  here,
  shown,
  onClear,
  onClose,
}: {
  here: Here
  shown: ShownList
  onClear: () => void
  onClose: () => void
}) => {
  const { say } = here
  const { list, items } = shown
  const hasPantry = pantryOf(here, list.household_id) !== undefined

  return (
    <section class="cart-card" data-still="cart card">
      <div class="grow">
        <h2>{say('things_in_cart', { count: clearable(items).length })}</h2>
        <div class="has-room">
          <p>{whatIsLeft(here, shown, (item) => isForNextTime(item, list))}</p>
          <p aria-hidden="true">{roomFor(here, shown)}</p>
        </div>
      </div>
      <div class="buttons">
        {hasPantry ? (
          <a class="button main" href={putAwayAt(list)}>
            {say('put_away')}
          </a>
        ) : null}
        <Button look={hasPantry ? 'plain' : 'main'} onClick={onClear}>
          {say('clear')}
        </Button>
      </div>
      <button type="button" class="round" aria-label={say('close')} onClick={onClose}>
        <Icon name="cross" />
      </button>
    </section>
  )
}
