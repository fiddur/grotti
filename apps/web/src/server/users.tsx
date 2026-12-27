import type { Say, User } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { sinceOf } from '../dates.ts'
import { Button, TextField } from '../form.tsx'
import { InviteDialog } from '../invite.tsx'
import { Card, Loaded, Page } from '../page.tsx'
import { NotFound } from '../pages/not-found.tsx'
import { useAnswer } from '../use.ts'
import { ServerTabs } from './tabs.tsx'
import { UserDialog } from './user-dialog.tsx'

const wayName = (way: string, say: Say): string =>
  way === 'passkey' ? say('passkey') : way === 'google' ? 'Google' : way

const UserRow = ({ here, user, onChoose }: { here: Here; user: User; onChoose: () => void }) => {
  const { say } = here
  const { name, email, role, paused, signs_in_with, households, last_here_at } = user

  return (
    <tr class={paused ? 'paused' : undefined}>
      <th scope="row">
        <Avatar person={user} />
        <span>
          <button type="button" class="as-link" onClick={onChoose}>
            {name}
          </button>
          {email === null ? null : <small>{email}</small>}
        </span>
      </th>
      <td data-label={say('role')}>
        {role === 'user' ? say('role_user') : <span class="chip">{say(`role_${role}`)}</span>}
        {paused ? <span class="chip warning">{say('paused')}</span> : null}
      </td>
      <td data-label={say('signs_in_with')}>
        {signs_in_with.length === 0
          ? say('nothing_works')
          : signs_in_with.map((way) => wayName(way, say)).join(', ')}
      </td>
      <td data-label={say('households')}>{households.length === 0 ? say('none') : households.join(', ')}</td>
      <td data-label={say('last_here')}>
        {last_here_at === null ? say('never') : sinceOf(last_here_at, here)}
      </td>
    </tr>
  )
}

const holds = ({ name, email }: User, sought: string): boolean =>
  `${name} ${email ?? ''}`.toLowerCase().includes(sought.trim().toLowerCase())

const ManyUsers = ({ here, users, load }: { here: Here; users: User[]; load: () => Promise<void> }) => {
  const { say } = here
  const [sought, setSought] = useState('')
  const [chosen, setChosen] = useState<string>()
  const shown = users.filter((user) => holds(user, sought))
  const user = users.find(({ id }) => id === chosen)

  return (
    <Card>
      <TextField
        label={say('find_user')}
        type="search"
        value={sought}
        onValue={setSought}
        autocomplete="off"
      />
      {shown.length === 0 ? (
        <p class="soft">{say('nobody_found')}</p>
      ) : (
        <table class="users">
          <thead>
            <tr>
              {(['name', 'role', 'signs_in_with', 'households', 'last_here'] as const).map((column) => (
                <th key={column} scope="col">
                  {say(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((one) => (
              <UserRow key={one.id} here={here} user={one} onChoose={() => setChosen(one.id)} />
            ))}
          </tbody>
        </table>
      )}
      {user === undefined ? null : (
        <UserDialog here={here} user={user} load={load} onClose={() => setChosen(undefined)} />
      )}
    </Card>
  )
}

const Roles = ({ say }: { say: Say }) => (
  <Card title={say('roles')}>
    <dl class="roles">
      {(['user', 'admin', 'superadmin'] as const).map((role) => (
        <div key={role}>
          <dt>{say(`role_${role}`)}</dt>
          <dd>{say(`role_${role}_text`)}</dd>
        </div>
      ))}
    </dl>
  </Card>
)

const Users = ({ here }: { here: Here }) => {
  const { say, state } = here
  const { answer, load } = useAnswer(() => call('list_users', {}))
  const [isInviting, setInviting] = useState(false)

  return (
    <Page
      title={say('users')}
      text={state.name}
      actions={
        <Button look="main" icon="plus" onClick={() => setInviting(true)}>
          {say('invite_user')}
        </Button>
      }
    >
      <ServerTabs here={here} on="users" />
      <Loaded answer={answer} say={say}>
        {({ users }) => <ManyUsers here={here} users={users} load={load} />}
      </Loaded>
      <Roles say={say} />
      {isInviting ? (
        <InviteDialog
          here={here}
          target={{ to: 'server', name: state.name }}
          onClose={() => setInviting(false)}
        />
      ) : null}
    </Page>
  )
}

export const UsersPage = ({ here }: { here: Here }) =>
  here.me.role === 'user' ? <NotFound say={here.say} /> : <Users here={here} />
