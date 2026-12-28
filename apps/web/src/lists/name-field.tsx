import type { Item } from '@grotti/shared'
import type { RefObject } from 'preact'

import { hasId } from '@grotti/shared'
import { useEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { shownIn } from '../copy/shown.ts'
import { Switch, TextField } from '../form.tsx'
import { Goods } from '../ica/goods.tsx'
import { canBeNamed, isNamedAsIca, langName } from '../names-in.ts'
import { pantryOf } from '../pantry/words.ts'
import { useTyped } from '../use-typed.ts'

const isWithin = ({ currentTarget, relatedTarget }: FocusEvent): boolean =>
  currentTarget instanceof Node && relatedTarget instanceof Node && currentTarget.contains(relatedTarget)

export const NameField = ({
  here,
  shown: { list },
  item,
  removed,
}: {
  here: Here
  shown: ShownList
  item: Item
  removed: RefObject<boolean>
}) => {
  const { say, live, lang: spoken } = here
  const [remembers, setRemembers] = useState(false)
  const namingOf = (name: string) =>
    name.trim() === item.name
      ? undefined
      : canBeNamed(pantryOf(here, list.household_id)?.things ?? [], list, item, name)
  const isStillThere = () => {
    if (removed.current === true) return false
    const shown = shownIn(live.now().copy).lists.find((one) => one.list.id === item.list_id)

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
        const named = namingOf(name)
        if (named !== undefined && remembers) {
          void live.make({
            operation: 'update_thing',
            input: { thing_id: named.thing.id, lang_names: [{ lang: named.lang, name }] },
          })
        }
        void live.make({
          operation: 'update_item',
          input: { list_id: item.list_id, item_id: item.id, name },
        })
      }
      setRemembers(false)

      return true
    },
  })
  const naming = namingOf(value)
  const asked = useRef(naming)
  asked.current = naming ?? asked.current
  const isNew = value.trim() !== item.name
  const wasWritten = useRef(isNew)
  wasWritten.current ||= isNew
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
      onFocusOut={(event) => {
        if (!isWithin(event)) save()
      }}
    >
      <TextField label={say('name')} value={value} onValue={write} autocomplete="off" />
      {wasWritten.current && isNamedAsIca(list) ? (
        <Goods here={here} written={isNew ? value : ''} onPick={write} />
      ) : null}
      {asked.current === undefined ? null : (
        <div
          class={naming === undefined ? 'only-room' : undefined}
          onMouseDown={(event) => event.preventDefault()}
        >
          <Switch
            label={say('remember_name_in', { lang: langName(asked.current.lang, spoken) })}
            hint={say('remember_name_in_text', { name: asked.current.thing.name })}
            on={remembers}
            onChange={setRemembers}
          />
        </div>
      )}
    </form>
  )
}
