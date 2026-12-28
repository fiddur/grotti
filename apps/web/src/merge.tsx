import type { Thing } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { useId, useState } from 'preact/hooks'

import type { Here } from './here.ts'

import { problemIn } from './api.ts'
import { isWaiting } from './copy/shown.ts'
import { Dialog } from './dialog.tsx'
import { focusNow } from './focus-now.ts'
import { Button, Form, Switch, TextField } from './form.tsx'
import { useInOrder } from './keys.ts'
import { alike, MOST_WITHOUT_SEARCH } from './merging.ts'
import { useDoing } from './use.ts'

type Named = Pick<Thing, 'id' | 'also_ids' | 'name' | 'section_id'> &
  Partial<Pick<Thing, 'other_names' | 'lang_names'>>

export interface Merged {
  id: string
  other_id: string
  remembers: boolean
}

const NOT_SENT = new Error('Something about one of them has not been sent')

interface Merging<One> {
  here: Here
  one: One
  textOf: (one: One) => string
  amountOfBoth: (both: { kept: One; gone: One; remembers: boolean }) => string
  canRemember?: (other: One) => boolean
  onMerge: (merged: Merged) => Promise<unknown>
  onClose: () => void
}

const Candidates = <One extends Named>({
  here: { say },
  one,
  others,
  textOf,
  onChosen,
}: Pick<Merging<One>, 'here' | 'one' | 'textOf'> & {
  others: readonly One[]
  onChosen: (other: One) => void
}) => {
  const [search, setSearch] = useState('')
  const found = useInOrder(alike(others, one, search), nameKey(search))

  return (
    <>
      <p>{say('merge_which')}</p>
      {others.length > MOST_WITHOUT_SEARCH + 1 ? (
        <TextField
          label={say('merge_search')}
          type="search"
          value={search}
          onValue={setSearch}
          autocomplete="off"
        />
      ) : null}
      {found.length === 0 ? (
        <p class="soft">{say(search.trim() === '' ? 'merge_alone' : 'merge_none')}</p>
      ) : (
        <ul class="rows to-choose">
          {found.map((other) => (
            <li key={other.id} data-still={`merge with ${other.id}`}>
              <button type="button" class="row" onClick={() => onChosen(other)}>
                <span class="grow">
                  <strong>{other.name}</strong>
                  <small>{textOf(other)}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

const Names = <One extends Named>({
  here: { say },
  both,
  kept,
  textOf,
  onKept,
}: Pick<Merging<One>, 'here' | 'textOf'> & {
  both: readonly One[]
  kept: One
  onKept: (id: string) => void
}) => {
  const group = useId()

  return (
    <fieldset class="picks">
      <legend>{say('merge_which_name')}</legend>
      {both.map((one, at) => (
        <label key={one.id} class="pick" data-still={`name of ${one.id}`}>
          <input
            type="radio"
            name={group}
            ref={at === 0 ? focusNow : undefined}
            checked={one.id === kept.id}
            onChange={() => onKept(one.id)}
          />
          <span>
            <strong>{one.name}</strong>
            <small>{textOf(one)}</small>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

const Outcome = <One extends Named>({
  here,
  one,
  other,
  textOf,
  amountOfBoth,
  canRemember = () => false,
  onMerge,
  onClose,
  onBack,
}: Merging<One> & { other: One; onBack: () => void }) => {
  const { say, live, contact } = here
  const [kept_id, setKept] = useState(one.id)
  const [remembers, setRemembers] = useState(true)
  const doing = useDoing(say, (failure, ...told) =>
    failure === NOT_SENT ? say('merge_waits') : problemIn(failure, ...told),
  )
  const [kept, gone] = kept_id === other.id ? [other, one] : [one, other]
  const isSameName = nameKey(one.name) === nameKey(other.name)
  const isRemembered = remembers && canRemember(other)
  const amount = amountOfBoth({ kept, gone, remembers: isRemembered })

  const sendAndMerge = async () => {
    await live.catchUp()
    if (isWaiting(live.now().copy, [one.id, other.id])) throw NOT_SENT
    await onMerge({ id: kept.id, other_id: gone.id, remembers: isRemembered })
  }

  const merge = async () => {
    if (!(await doing.run(sendAndMerge, { not_found: 'merge_gone' }))) return
    await live.catchUp()
    onClose()
  }

  return (
    <Form doing={doing} onSubmit={() => void merge()}>
      {isSameName ? null : (
        <Names here={here} both={[one, other]} kept={kept} textOf={textOf} onKept={setKept} />
      )}
      {canRemember(other) ? (
        <Switch
          label={say('merge_remember')}
          hint={say('merge_remember_text', { name: gone.name })}
          on={remembers}
          onChange={setRemembers}
        />
      ) : null}
      <p>
        <strong>
          {amount === ''
            ? say('merge_becomes_plain', { name: kept.name })
            : say('merge_becomes', { name: kept.name, amount })}
        </strong>{' '}
        <span class="soft">{say('merge_no_undo')}</span>
      </p>
      <div class="buttons" data-still="merge">
        <Button look="main" type="submit" busy={doing.busy} off={contact !== 'good'}>
          {say('merge_do')}
        </Button>
        <Button focused={isSameName} onClick={onBack}>
          {say('merge_back')}
        </Button>
      </div>
    </Form>
  )
}

export const MergeDialog = <One extends Named>({
  others,
  ...merging
}: Merging<One> & { others: readonly One[] }) => {
  const { here, one, textOf, onClose } = merging
  const [chosen, setChosen] = useState<string>()
  const other = others.find(({ id }) => id === chosen)

  return (
    <Dialog title={here.say('merge_title', { name: one.name })} say={here.say} onClose={onClose}>
      {other === undefined ? (
        <Candidates
          here={here}
          one={one}
          others={others}
          textOf={textOf}
          onChosen={({ id }) => setChosen(id)}
        />
      ) : (
        <Outcome {...merging} other={other} onBack={() => setChosen(undefined)} />
      )}
    </Dialog>
  )
}
