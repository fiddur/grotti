import type { ServerRole, User } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Choice, Problem } from '../form.tsx'
import { useDoing } from '../use.ts'
import { SignInLinkFor } from './sign-in-link.tsx'

interface Changing {
  here: Here
  user: User
  load: () => Promise<void>
  onClose: () => void
}

const RoleChoice = ({ here: { say, me, refresh }, user, load }: Changing) => {
  const doing = useDoing(say)
  const roles = (['user', 'admin', 'superadmin'] as const).map((value) => ({
    value,
    label: say(`role_${value}`),
  }))
  const setRole = async (role: ServerRole) => {
    await call('set_user_role', { account_id: user.id, role })
    if (user.id === me.id) await refresh()
    if (user.id !== me.id || role !== 'user') await load()
  }

  return (
    <>
      <Choice
        label={say('role')}
        hint={say(`role_${user.role}_text`)}
        value={user.role}
        options={roles}
        busy={doing.busy}
        onValue={(role) => void doing.run(() => setRole(role), { conflict: 'last_superadmin' })}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </>
  )
}

const StopOrRemove = ({
  here: { say },
  user: { paused },
  busy,
  onResume,
  onAsk,
}: Pick<Changing, 'here' | 'user'> & {
  busy: boolean
  onResume: () => void
  onAsk: (what: 'pause' | 'remove') => void
}) => (
  <div class="buttons">
    {paused ? (
      <Button busy={busy} onClick={onResume}>
        {say('resume')}
      </Button>
    ) : (
      <Button onClick={() => onAsk('pause')}>{say('pause')}</Button>
    )}
    <Button look="quiet" onClick={() => onAsk('remove')}>
      {say('remove_user')}
    </Button>
  </div>
)

export const UserDialog = (all: Changing) => {
  const { here, user, load, onClose } = all
  const { say, me } = here
  const { id: account_id, name } = user
  const [asking, setAsking] = useState<'pause' | 'remove'>()
  const doing = useDoing(say)
  const isAbove = me.role === 'superadmin'
  const isInCare = user.id !== me.id && (isAbove || user.role === 'user')

  if (asking !== undefined) {
    const isRemoving = asking === 'remove'

    return (
      <Confirm
        title={isRemoving ? say('remove_user') : `${say('pause')} ${name}?`}
        text={say(isRemoving ? 'remove_user_text' : 'pause_text', { name })}
        action={say(isRemoving ? 'remove_user' : 'pause')}
        say={say}
        onClose={onClose}
        act={async () => {
          await call(isRemoving ? 'remove_user' : 'pause_user', { account_id })
          await load()
        }}
      />
    )
  }

  return (
    <Dialog title={name} say={say} onClose={onClose}>
      {user.email === null ? null : <p class="soft">{user.email}</p>}
      {isAbove ? <RoleChoice {...all} /> : <p>{say(`role_${user.role}_text`)}</p>}
      {isAbove && !user.paused ? <SignInLinkFor here={here} user={user} /> : null}
      {isInCare ? (
        <StopOrRemove
          here={here}
          user={user}
          busy={doing.busy}
          onAsk={setAsking}
          onResume={() =>
            void doing.run(async () => {
              await call('resume_user', { account_id })
              await load()
            })
          }
        />
      ) : null}
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </Dialog>
  )
}
