import type { Author, Item } from '@grotti/shared'

import { createPortal } from 'preact/compat'
import { useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { AddedMeanwhile, Untold } from './added.ts'

import { Icon } from '../icons.tsx'
import { addedMeanwhile, whoAdded } from './added.ts'

export interface Added {
  item: Item
  by: Author
}

export const useAddedMeanwhile = (
  here: Here,
  shown: ShownList,
  began_at: string | undefined,
): { added: Added[]; forget: () => void } => {
  const state = useRef<AddedMeanwhile>()
  const [, look] = useState(0)
  state.current = addedMeanwhile(state.current, here, shown, began_at)
  const untold: readonly Untold[] = state.current?.untold ?? []

  return {
    added: untold.flatMap(({ id, by }) => {
      const item = shown.items.find((one) => one.id === id)

      return item === undefined ? [] : [{ item, by }]
    }),
    forget: () => {
      if (state.current !== undefined) state.current = { ...state.current, untold: [] }
      look((times) => times + 1)
    },
  }
}

export const TellOfAdded = ({
  here,
  added,
  onShow,
  onClose,
}: {
  here: Here
  added: Added[]
  onShow: () => void
  onClose: () => void
}) => {
  const { say } = here
  const [one] = added
  const room = document.querySelector('#on-top-of-page')
  if (one === undefined || room === null) return null

  return createPortal(
    <section class="sent-now" role="status" data-still="added meanwhile">
      <Icon name="plus" />
      <p class="grow">
        {added.length === 1
          ? say('added_while_shopping', {
              who: whoAdded(here, one.by),
              name: one.item.name,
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
