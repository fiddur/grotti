import type { Thing } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { useId, useState } from 'preact/hooks'

import type { Here } from './here.ts'

import { Dialog } from './dialog.tsx'
import { Button, Form, Switch, TextField } from './form.tsx'
import { alike, MOST_SHOWN } from './merging.ts'
import { useDoing } from './use.ts'

type Named = Pick<Thing, 'id' | 'name' | 'section_id'> & Partial<Pick<Thing, 'other_names'>>

export interface Merged {
  id: string
  other_id: string
  remembers: boolean
}

const Picks = <One extends { id: string; name: string }>({
  title,
  all,
  chosen,
  textOf,
  onChosen,
}: {
  title: string
  all: readonly One[]
  chosen: string | undefined
  textOf?: (one: One) => string
  onChosen: (id: string) => void
}) => {
  const group = useId()

  return (
    <fieldset class="picks">
      <legend>{title}</legend>
      {all.map((one) => {
        const text = textOf?.(one) ?? ''

        return (
          <label key={one.id} class="pick">
            <input type="radio" name={group} checked={one.id === chosen} onChange={() => onChosen(one.id)} />
            <span>
              <strong>{one.name}</strong>
              {text === '' ? null : <small>{text}</small>}
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}

interface Pair<One> {
  one: One
  other: One
}

const Outcome = <One extends Named>({
  here: { say },
  pair: { one, other },
  kept,
  amount,
  remembering,
  onNamed,
}: {
  here: Here
  pair: Pair<One>
  kept: One
  amount: string
  remembering: { on: boolean; set: (on: boolean) => void } | undefined
  onNamed: (id: string) => void
}) => {
  const gone = kept === one ? other : one
  const { name } = kept

  return (
    <>
      {nameKey(other.name) === nameKey(one.name) ? null : (
        <Picks title={say('merge_which_name')} all={[one, other]} chosen={kept.id} onChosen={onNamed} />
      )}
      {remembering === undefined ? null : (
        <Switch
          label={say('merge_remember')}
          hint={say('merge_remember_text', { name: gone.name })}
          on={remembering.on}
          onChange={remembering.set}
        />
      )}
      <p>
        <strong>
          {amount === '' ? say('merge_becomes_plain', { name }) : say('merge_becomes', { name, amount })}
        </strong>
        {'. '}
        <span class="soft">{say('merge_no_undo')}</span>
      </p>
    </>
  )
}

const Candidates = <One extends Named>({
  here: { say },
  one,
  others,
  chosen,
  textOf,
  onChosen,
}: {
  here: Here
  one: One
  others: readonly One[]
  chosen: string | undefined
  textOf: (other: One) => string
  onChosen: (id: string | undefined) => void
}) => {
  const [search, setSearch] = useState('')
  const found = alike(others, one, search)
  const shown = found.slice(0, MOST_SHOWN)
  const count = found.length - shown.length
  const look = (wanted: string) => {
    setSearch(wanted)
    if (!alike(others, one, wanted).some(({ id }) => id === chosen)) onChosen(undefined)
  }

  return (
    <>
      {others.length > MOST_SHOWN + 1 ? (
        <TextField label={say('merge_search')} value={search} onValue={look} autocomplete="off" />
      ) : null}
      {shown.length === 0 ? (
        <p class="soft">{say(search.trim() === '' ? 'merge_alone' : 'merge_none')}</p>
      ) : (
        <Picks title={say('merge_which')} all={shown} chosen={chosen} textOf={textOf} onChosen={onChosen} />
      )}
      {count === 0 ? null : <p class="hint">{say('merge_more', { count })}</p>}
    </>
  )
}

export const MergeDialog = <One extends Named>({
  here,
  one,
  others,
  textOf,
  amountWith,
  canRemember = () => false,
  onMerge,
  onClose,
}: {
  here: Here
  one: One
  others: readonly One[]
  textOf: (other: One) => string
  amountWith: (other: One) => string
  canRemember?: (other: One) => boolean
  onMerge: (merged: Merged) => Promise<unknown>
  onClose: () => void
}) => {
  const { say, live, contact } = here
  const [chosen, setChosen] = useState<string>()
  const [named, setNamed] = useState(one.id)
  const [remembers, setRemembers] = useState(true)
  const doing = useDoing(say)
  const other = others.find(({ id }) => id === chosen)
  const kept = other !== undefined && named === other.id ? other : one

  const merge = async () => {
    if (other === undefined) return
    const { id: other_id } = kept === one ? other : one
    const input = { id: kept.id, other_id, remembers: remembers && canRemember(other) }
    if (!(await doing.run(() => onMerge(input), { not_found: 'merge_gone' }))) return
    await live.catchUp()
    onClose()
  }

  return (
    <Dialog title={say('merge_title', { name: one.name })} say={say} onClose={onClose}>
      <Form doing={doing} onSubmit={() => void merge()}>
        <Candidates
          here={here}
          one={one}
          others={others}
          chosen={chosen}
          textOf={textOf}
          onChosen={setChosen}
        />
        {other === undefined ? null : (
          <Outcome
            here={here}
            pair={{ one, other }}
            kept={kept}
            amount={amountWith(other)}
            remembering={canRemember(other) ? { on: remembers, set: setRemembers } : undefined}
            onNamed={setNamed}
          />
        )}
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy} off={other === undefined || contact !== 'good'}>
            {say('merge_do')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}
