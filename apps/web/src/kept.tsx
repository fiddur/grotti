import type { Kept, Touch } from '@grotti/shared'

import { doerOf } from '@grotti/shared'

import type { Here } from './here.ts'

import { Avatar } from './avatar.tsx'
import { momentOf } from './dates.ts'
import { Button } from './form.tsx'

const deedsIn = ({ removal, because }: Kept) =>
  [removal, ...because].toSorted((one, other) => Date.parse(one.at) - Date.parse(other.at))

export type Did = Pick<Touch, 'by' | 'did'> & Partial<Touch>

export const KeptChoice = ({
  here,
  kept,
  on,
  tell,
  who_sees,
  onRemoved,
}: {
  here: Here
  kept: Kept
  on: { item_id: string } | { thing_id: string }
  tell: (deed: Did) => string
  who_sees: string
  onRemoved: () => void
}) => {
  const { say, live } = here
  const isUsedUp = kept.removal.did === 'used_up'
  const choose = (keep: boolean) => {
    void live.make({ operation: 'resolve_kept', input: { ...on, keep } })
    if (!keep && !isUsedUp) onRemoved()
  }

  return (
    <section class="kept-choice" data-still="kept choice">
      <p>
        <strong>{say('kept_because')}</strong>
      </p>
      <ol class="deeds">
        {deedsIn(kept).map((deed) => (
          <li key={`${deed.seq} ${deed.by.id} ${deed.did} ${deed.place_id ?? ''}`}>
            <Avatar person={doerOf(deed)} />
            <span class="grow">
              <small>{momentOf(deed.at, here)}</small>
              <span>{tell(deed)}</span>
            </span>
          </li>
        ))}
      </ol>
      <div class="buttons halves">
        <Button look="main" onClick={() => choose(true)}>
          {say('keep_it')}
        </Button>
        <Button onClick={() => choose(false)}>{say(isUsedUp ? 'it_is_used_up' : 'remove_it')}</Button>
      </div>
      <p class="hint">{who_sees}</p>
    </section>
  )
}
