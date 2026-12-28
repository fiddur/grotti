import type { IcaList, ListSummary } from '@grotti/shared'

import { useId, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call, codeOf } from '../api.ts'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Loaded } from '../page.tsx'
import { useAnswer, useDoing } from '../use.ts'

const NEW = ''

const isNamedAs =
  (wanted: string) =>
  ({ name }: IcaList): boolean =>
    name.trim().toLowerCase() === wanted.trim().toLowerCase()

export const WhatGoesWhere = ({ here: { say }, first }: { here: Here; first?: string }) => (
  <div class="points">
    <div>
      <Icon name="sync" />
      <p>
        <strong>{say('ica_both_ways')}</strong>
        {say('ica_both_ways_text')} {first}
      </p>
    </div>
    <div>
      <Icon name="lock" />
      <p>
        <strong>{say('ica_stays')}</strong>
        {say('ica_stays_text')}
      </p>
    </div>
  </div>
)

const Choosing = ({
  here,
  list,
  there,
  onChanged,
  onLinked,
  onCancel,
}: {
  here: Here
  list: ListSummary
  there: IcaList[]
  onChanged: () => Promise<unknown>
  onLinked?: (() => void) | undefined
  onCancel: () => void
}) => {
  const { say, live } = here
  const [chosen, setChosen] = useState(there.find(isNamedAs(list.name))?.id ?? NEW)
  const doing = useDoing(say)
  const group = useId()
  const picked = there.find(({ id }) => id === chosen)
  const options = [
    ...there.map(({ id, name, item_count: count }) => ({
      id,
      name,
      text: say(count === 0 ? 'ica_left_none' : count === 1 ? 'ica_left_one' : 'ica_left_many', { count }),
    })),
    { id: NEW, name: say('ica_new'), text: say('ica_new_text', { name: list.name }) },
  ]
  const link = async () => {
    const isLinked = await doing.run(
      () =>
        call('link_ica_list', {
          list_id: list.id,
          ...(chosen === NEW ? { new_name: list.name } : { ica_list_id: chosen }),
        }),
      { conflict: 'ica_taken', other_server_failed: 'ica_failed' },
    )
    if (isLinked) await live.catchUp()
    await onChanged()
    if (isLinked) onLinked?.()
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void link()
      }}
    >
      <fieldset class="picks">
        <legend>{say('ica_which', { name: list.name })}</legend>
        {options.map(({ id, name, text }) => (
          <label key={id} class="pick">
            <input type="radio" name={group} checked={id === chosen} onChange={() => setChosen(id)} />
            <span>
              <strong>{name}</strong>
              <small>{text}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <WhatGoesWhere
        here={here}
        first={
          picked === undefined || picked.item_count === 0
            ? say('ica_first_empty')
            : say('ica_first', { name: picked.name })
        }
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      <div class="buttons">
        <Button look="main" type="submit" busy={doing.busy}>
          {say('ica_link')}
        </Button>
        <Button onClick={onCancel}>{say('cancel')}</Button>
      </div>
      {list.people.length > 1 ? <p class="hint">{say('ica_everyone', { name: list.name })}</p> : null}
    </form>
  )
}

export const IcaPick = ({
  here,
  list,
  onChanged,
  onLinked,
  onCancel,
}: {
  here: Here
  list: ListSummary
  onChanged: () => Promise<unknown>
  onLinked?: (() => void) | undefined
  onCancel: () => void
}) => {
  const asked = useAnswer(() =>
    call('list_ica_lists', {}).catch((failure: unknown) => {
      if (codeOf(failure) === 'conflict') void onChanged()
      throw failure
    }),
  )

  return (
    <Loaded asked={asked} say={here.say} problems={{ other_server_failed: 'ica_failed' }}>
      {({ lists }) => (
        <Choosing
          key={list.id}
          here={here}
          list={list}
          there={lists}
          onChanged={onChanged}
          onLinked={onLinked}
          onCancel={onCancel}
        />
      )}
    </Loaded>
  )
}
