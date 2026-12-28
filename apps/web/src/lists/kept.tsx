import type { Item, Kept } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { Avatar } from '../avatar.tsx'
import { momentOf } from '../dates.ts'
import { Button } from '../form.tsx'
import { deedOf } from './words.ts'

const deedsIn = ({ removal, because }: Kept) =>
  [removal, ...because].toSorted((one, other) => Date.parse(one.at) - Date.parse(other.at))

export const KeptChoice = ({
  here,
  shown,
  item,
  kept,
  onRemoved,
}: {
  here: Here
  shown: ShownList
  item: Item
  kept: Kept
  onRemoved: () => void
}) => {
  const { say, live } = here
  const choose = (keep: boolean) => {
    void live.make({ operation: 'resolve_kept', input: { item_id: item.id, keep } })
    if (!keep) onRemoved()
  }

  return (
    <section class="kept-choice">
      <p>
        <strong>{say('kept_because')}</strong>
      </p>
      <ol class="deeds">
        {deedsIn(kept).map((deed) => (
          <li key={`${deed.seq} ${deed.by.id} ${deed.did}`}>
            <Avatar person={deed.by} />
            <span class="grow">
              <small>{momentOf(deed.at, here)}</small>
              <span>{deedOf(here, shown, deed, item.name)}</span>
            </span>
          </li>
        ))}
      </ol>
      <div class="buttons halves">
        <Button look="main" onClick={() => choose(true)}>
          {say('keep_it')}
        </Button>
        <Button onClick={() => choose(false)}>{say('remove_it')}</Button>
      </div>
      <p class="hint">{say('kept_everyone')}</p>
    </section>
  )
}
