import type { Item } from '@grotti/shared'

import { adderOf } from '@grotti/shared'
import { createPortal } from 'preact/compat'
import { useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { AddedMeanwhile } from './added.ts'

import { Icon } from '../icons.tsx'
import { addedMeanwhile } from './added.ts'
import { nameOf } from './words.ts'

export const useAddedMeanwhile = (
  here: Here,
  shown: ShownList,
  began_at: string | undefined,
): { added: Item[]; forget: () => void } => {
  const state = useRef<AddedMeanwhile>()
  const [, look] = useState(0)
  state.current = addedMeanwhile(state.current, here, shown, began_at)
  const untold: readonly string[] = state.current?.untold ?? []

  return {
    added: shown.items.filter(({ id }) => untold.includes(id)),
    forget: () => {
      if (state.current !== undefined) state.current = { ...state.current, untold: [] }
      look((times) => times + 1)
    },
  }
}

export const TellOfAdded = ({
  here: { say },
  shown: { list },
  added,
  onShow,
  onClose,
}: {
  here: Here
  shown: ShownList
  added: Item[]
  onShow: () => void
  onClose: () => void
}) => {
  const [one] = added
  const room = document.querySelector('#on-top-of-page')
  if (one === undefined || room === null) return null

  return createPortal(
    <section class="sent-now" role="status" data-still="added meanwhile">
      <Icon name="plus" />
      <p class="grow">
        {added.length === 1
          ? say('added_while_shopping', {
              who: nameOf({ say }, adderOf(one.added_by, list.fed_by)),
              name: one.name,
            })
          : say('added_while_shopping_many', { count: added.length })}
      </p>
      <button type="button" class="as-link show-added" onClick={onShow}>
        {say('show_added')}
      </button>
      <button type="button" class="round" aria-label={say('close')} onClick={onClose}>
        <Icon name="cross" />
      </button>
    </section>,
    room,
  )
}
