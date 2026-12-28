import type { Item } from '@grotti/shared'
import type { RefObject } from 'preact'

import { hasId } from '@grotti/shared'
import { useEffect, useRef } from 'preact/hooks'

import type { Here } from '../here.ts'

import { shownIn } from '../copy/shown.ts'
import { TextField } from '../form.tsx'
import { useTyped } from '../use-typed.ts'

export const NameField = ({
  here: { say, live },
  item,
  removed,
}: {
  here: Here
  item: Item
  removed: RefObject<boolean>
}) => {
  const isStillThere = () => {
    if (removed.current === true) return false
    const shown = shownIn(live.now().copy).lists.find(({ list }) => list.id === item.list_id)

    return shown?.items.some((one) => hasId(one, item.id)) === true
  }
  const { value, write, drop, save } = useTyped({
    now: item.name,
    send: (name) => {
      if (name === '') {
        drop()

        return false
      }
      if (isStillThere()) {
        void live.make({
          operation: 'update_item',
          input: { list_id: item.list_id, item_id: item.id, name },
        })
      }

      return true
    },
  })
  const latest = useRef(save)
  latest.current = save
  useEffect(() => () => latest.current(), [])

  return (
    <form
      data-saves
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onFocusOut={save}
    >
      <TextField label={say('name')} value={value} onValue={write} autocomplete="off" />
    </form>
  )
}
