import type { Say, Thing } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { useState } from 'preact/hooks'

import { call } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Problem, TextField } from '../form.tsx'
import { Loaded } from '../page.tsx'
import { useAnswer, useDoing } from '../use.ts'

const Things = ({
  things,
  name,
  say,
  onMade,
}: {
  things: readonly Thing[]
  name: string
  say: Say
  onMade: () => void
}) => {
  const [q, setQ] = useState('')
  const doing = useDoing(say)
  const wanted = nameKey(q)
  const found = things
    .filter((thing) => [thing.name, ...thing.other_names].some((one) => nameKey(one).includes(wanted)))
    .toSorted((one, other) => one.name.localeCompare(other.name, 'sv'))
  const remember = async (chosen: Thing) => {
    const { thing } = await call('get_thing', { thing_id: chosen.id })
    await call('update_thing', { thing_id: chosen.id, other_names: [...thing.other_names, name] })
    onMade()
  }
  if (things.length === 0) return <p>{say('recipe_no_things')}</p>

  return (
    <>
      <TextField label={say('recipe_find_thing')} type="search" value={q} onValue={setQ} autocomplete="off" />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {found.length === 0 ? <p class="soft">{say('recipe_no_such_thing')}</p> : null}
      <ul class="rows to-choose">
        {found.map((thing) => (
          <li key={thing.id}>
            <button
              type="button"
              class="row"
              aria-disabled={doing.busy || undefined}
              onClick={() => {
                if (!doing.busy) void doing.run(() => remember(thing))
              }}
            >
              <span class="grow">
                <strong>{thing.name}</strong>
                {thing.other_names.length === 0 ? null : <small>{thing.other_names.join(', ')}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

export const HaveIt = ({
  household_id,
  name,
  say,
  onClose,
  onMade,
}: {
  household_id: string
  name: string
  say: Say
  onClose: () => void
  onMade: () => void
}) => {
  const asked = useAnswer(() => call('get_pantry', { household_id }), [household_id])

  return (
    <Dialog title={say('recipe_which', { name })} say={say} onClose={onClose}>
      <p class="soft">{say('recipe_which_text')}</p>
      <Loaded asked={asked} say={say}>
        {({ things }) => <Things things={things} name={name} say={say} onMade={onMade} />}
      </Loaded>
    </Dialog>
  )
}
