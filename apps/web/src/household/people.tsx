import type { HouseholdRole, Member } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Choice, Problem } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

const ChangeMember = ({
  here: { say, me, refresh },
  household,
  put,
  member: { person, role },
  onClose,
}: InHousehold & { member: Member; onClose: () => void }) => {
  const [isRemoving, setRemoving] = useState(false)
  const doing = useDoing(say)
  const who = { household_id: household.id, account_id: person.id }
  const options = [
    { value: 'runs', label: say('runs') },
    { value: 'member', label: say('member') },
  ] as const
  const setRole = (wanted: HouseholdRole) =>
    void doing.run(
      async () => {
        put(await call('set_member_role', { ...who, role: wanted }))
        await refresh()
      },
      { conflict: 'someone_has_to_run' },
    )

  if (isRemoving) {
    return (
      <Confirm
        title={say('remove_from_household')}
        text={say('remove_from_household_text', { name: person.name })}
        action={say('remove')}
        say={say}
        onClose={onClose}
        act={async () => {
          put(await call('remove_member', who))
          await refresh()
        }}
      />
    )
  }

  return (
    <Dialog title={person.name} say={say} onClose={onClose}>
      <Choice
        label={say('role')}
        hint={say('role_text')}
        value={role}
        options={options}
        busy={doing.busy}
        onValue={setRole}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {person.id === me.id ? null : (
        <div class="buttons">
          <Button look="quiet" onClick={() => setRemoving(true)}>
            {say('remove_from_household')}
          </Button>
        </div>
      )}
    </Dialog>
  )
}

const Leave = ({
  here: { say, refresh },
  household: { id: household_id, members },
  put,
  onClose,
}: InHousehold & { onClose: () => void }) => {
  const isLast = members.length === 1
  const leave = async () => {
    const now = await call('get_household', { household_id })
    put(now)
    if (now.members.length === 1 && !isLast) return 'ask again'
    await call('leave_household', { household_id, ...(isLast ? { and_delete: true } : {}) })
    await refresh()
    history.replaceState(null, '', '/')
    location.reload()

    return 'left'
  }

  return (
    <Confirm
      title={say('leave_household')}
      text={say(isLast ? 'leave_last_text' : 'leave_text')}
      action={say(isLast ? 'leave_and_delete' : 'leave_household')}
      say={say}
      problems={{ conflict: 'someone_has_to_run' }}
      onClose={onClose}
      act={leave}
    />
  )
}

export const People = (all: InHousehold) => {
  const { here, household } = all
  const { say, me } = here
  const [chosen, setChosen] = useState<string>()
  const [isLeaving, setLeaving] = useState(false)
  const member = household.members.find(({ person }) => person.id === chosen)

  return (
    <Card title={say('people')}>
      <ul class="rows">
        {household.members.map(({ person, role }) => {
          const content = (
            <>
              <Avatar person={person} />
              <strong class="grow">
                {person.id === me.id ? say('you_too', { name: person.name }) : person.name}
              </strong>
              <small>{say(role)}</small>
            </>
          )

          return (
            <li key={person.id}>
              {household.role === 'runs' ? (
                <button type="button" class="row" onClick={() => setChosen(person.id)}>
                  {content}
                </button>
              ) : (
                <div class="row">{content}</div>
              )}
            </li>
          )
        })}
      </ul>
      <div class="buttons">
        <Button look="quiet" icon="leave" onClick={() => setLeaving(true)}>
          {say('leave_household')}
        </Button>
      </div>
      {member === undefined ? null : (
        <ChangeMember {...all} member={member} onClose={() => setChosen(undefined)} />
      )}
      {isLeaving ? <Leave {...all} onClose={() => setLeaving(false)} /> : null}
    </Card>
  )
}
