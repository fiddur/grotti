import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { dayOf } from '../dates.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Invite } from '../invite.tsx'
import { useDoing } from '../use.ts'

interface Sharing {
  here: Here
  shown: ShownList
}

const seers = ({ me, say, copy }: Here, { list }: ShownList) => {
  const guests = new Set(list.guests.map(({ person }) => person.id))
  const own = list.people.filter(({ id }) => !guests.has(id))
  const household = copy.households.find(({ id }) => id === list.household_id)
  if (household !== undefined) {
    return {
      title: say('everyone_in', { name: household.name }),
      text: say('new_members_too', { names: own.map(({ name }) => name).join(', ') }),
    }
  }
  if (own.length > 1) return { title: own.map(({ name }) => name).join(', '), text: '' }

  return {
    title:
      list.made_by === null || list.made_by.id === me.id
        ? say('only_you')
        : say('only_maker', { name: list.made_by.name }),
    text: say('only_maker_text'),
  }
}

const rightsText = ({ say, me }: Here, { list }: ShownList): string => {
  if (list.made_by === null) return say('list_rights')

  return list.made_by.id === me.id
    ? say('list_rights_you')
    : say('list_rights_maker', { name: list.made_by.name })
}

const ONLY_ME = 'only_me'

const Whose = ({ here, shown: { list }, onDone }: Sharing & { onDone: () => void }) => {
  const { say, households, live, contact } = here
  const [chosen, setChosen] = useState(list.household_id ?? ONLY_ME)
  const doing = useDoing(say)
  const save = async () => {
    await call('set_list_household', { list_id: list.id, household_id: chosen === ONLY_ME ? null : chosen })
    await live.catchUp()
    onDone()
  }

  return (
    <div class="stack">
      <Choice
        label={say('change_who')}
        hint={say('moving_list_text')}
        value={chosen}
        options={[
          ...households.map(({ id, name }) => ({ value: id, label: say('everyone_in', { name }) })),
          { value: ONLY_ME, label: say('only_me') },
        ]}
        onValue={setChosen}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      <div class="buttons">
        <Button look="main" busy={doing.busy} off={contact !== 'good'} onClick={() => void doing.run(save)}>
          {say('save')}
        </Button>
        <Button onClick={onDone}>{say('cancel')}</Button>
      </div>
    </div>
  )
}

const Seers = ({ here, shown }: Sharing) => {
  const { say, lang, live, contact } = here
  const { list } = shown
  const [isChanging, setChanging] = useState(false)
  const doing = useDoing(say)
  const { title, text } = seers(here, shown)
  if (isChanging) return <Whose here={here} shown={shown} onDone={() => setChanging(false)} />

  return (
    <section>
      <h3>{say('who_sees_list')}</h3>
      <ul class="rows">
        <li>
          <Icon name={list.household_id === null ? 'account' : 'home'} />
          <span class="grow">
            <strong>{title}</strong>
            {text === '' ? null : <small>{text}</small>}
          </span>
          {list.can_manage ? (
            <Button off={contact !== 'good'} onClick={() => setChanging(true)}>
              {say('change')}
            </Button>
          ) : null}
        </li>
        {list.guests.map(({ person, joined_at }) => (
          <li key={person.id}>
            <Avatar person={person} />
            <span class="grow">
              <strong>{person.name}</strong>
              <small>{say('guest_since', { date: dayOf(joined_at, lang) })}</small>
            </span>
            {list.can_manage ? (
              <Button
                busy={doing.busy}
                off={contact !== 'good'}
                onClick={() =>
                  void doing.run(async () => {
                    await call('remove_guest', { list_id: list.id, account_id: person.id })
                    await live.catchUp()
                  })
                }
              >
                {say('remove')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </section>
  )
}

export const ShareDialog = ({ here, shown, onClose }: Sharing & { onClose: () => void }) => {
  const { say, contact } = here
  const { list } = shown

  return (
    <Dialog title={say('share_list', { name: list.name })} say={say} onClose={onClose}>
      <Seers here={here} shown={shown} />
      <section class="stack">
        <h3>{say('invite_someone')}</h3>
        {contact === 'good' ? (
          <Invite here={here} target={{ to: 'list', list_id: list.id, name: list.name }} />
        ) : (
          <p class="warn">{say('needs_connection')}</p>
        )}
      </section>
      <p class="hint">{rightsText(here, shown)}</p>
    </Dialog>
  )
}
