import type { OutputOf, ProviderKey } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { sinceOf } from '../dates.ts'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { newLang } from '../language.ts'
import { Card, Loaded } from '../page.tsx'
import { PasskeyPlace } from '../sign-in/passkey-place.tsx'
import { deviceName, makePasskey, passkeyProblem } from '../sign-in/passkey.ts'
import { goToProvider } from '../sign-in/providers.tsx'
import { signInProblem, takeParam } from '../sign-in/told.ts'
import { useAnswer, useDoing } from '../use.ts'

type Way = OutputOf<'list_sign_ins'>['sign_ins'][number]

const AddPasskey = ({
  here,
  onClose,
  onDone,
}: {
  here: Here
  onClose: () => void
  onDone: () => Promise<void>
}) => {
  const { say } = here
  const [name, setName] = useState(deviceName)
  const doing = useDoing(say, passkeyProblem)
  const add = async () => {
    await makePasskey({ for: 'add' }, name)
    await onDone()
    onClose()
  }

  return (
    <Dialog title={say('add_passkey')} say={say} onClose={onClose}>
      <PasskeyPlace outer={here}>
        <Form doing={doing} onSubmit={() => void doing.run(add)}>
          <TextField
            label={say('passkey_name')}
            hint={say('passkey_name_text')}
            value={name}
            onValue={setName}
            required
            autocomplete="off"
          />
          <div class="buttons">
            <Button look="main" icon="key" type="submit" busy={doing.busy}>
              {say('add_passkey')}
            </Button>
          </div>
        </Form>
      </PasskeyPlace>
    </Dialog>
  )
}

const describe = ({ kind, works, last_used_at, created_at }: Way, here: Here): string => {
  const { say, state } = here
  if (!works) return say('way_stopped')
  if (kind === 'google') return 'Google'
  if (kind !== 'passkey') return state.oidc ?? kind

  return last_used_at === null
    ? say('passkey_made', { date: sinceOf(created_at, here, 'inside') })
    : say('passkey_used', { date: sinceOf(last_used_at, here, 'inside') })
}

export const Ways = ({ here }: { here: Here }) => {
  const { say, state } = here
  const asked = useAnswer(() => call('list_sign_ins', {}))
  const [isAdding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Way>()
  const [told, setTold] = useState(() => signInProblem(say))
  const [isLockedOut, setLockedOut] = useState(() => takeParam('add') !== null)
  const doing = useDoing(say)
  const onAdded = () => {
    setTold(undefined)
    setLockedOut(false)

    return asked.load()
  }
  const connect = (key: ProviderKey) =>
    void doing.run(() => goToProvider(key, { for: 'add', ...newLang() }), {
      conflict: 'problem_provider_off',
      other_server_failed: 'service_failed',
    })

  return (
    <Card still="ways card" title={say('ways')} text={say('ways_text')}>
      {isLockedOut ? (
        <p class="told" role="status">
          {say('ways_add_now')}
        </p>
      ) : null}
      {told === undefined ? null : <Problem>{told}</Problem>}
      <Loaded asked={asked} say={say}>
        {({ sign_ins }) => (
          <ul class="rows">
            {sign_ins.map((way) => (
              <li key={way.id} data-still={`way ${way.id}`}>
                <Icon name={way.kind === 'passkey' ? 'key' : 'household'} />
                <span class="grow">
                  <strong>{way.name}</strong>
                  <small>{describe(way, here)}</small>
                </span>
                <Button label={`${say('remove')} ${way.name}`} onClick={() => setRemoving(way)}>
                  {say('remove')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      <div class="buttons" data-still="ways buttons">
        <Button
          look={isLockedOut ? 'main' : 'plain'}
          icon="plus"
          busy={doing.busy}
          onClick={() => setAdding(true)}
        >
          {say('add_passkey')}
        </Button>
        {state.google ? (
          <Button busy={doing.busy} onClick={() => connect('google')}>
            {say('connect_google')}
          </Button>
        ) : null}
        {state.oidc === null ? null : (
          <Button busy={doing.busy} onClick={() => connect('oidc')}>
            {say('connect_service', { service: state.oidc })}
          </Button>
        )}
      </div>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {isAdding ? <AddPasskey here={here} onClose={() => setAdding(false)} onDone={onAdded} /> : null}
      {removing === undefined ? null : (
        <Confirm
          title={say('remove_way', { name: removing.name })}
          text={say(removing.kind === 'passkey' ? 'remove_passkey_text' : 'remove_way_text')}
          action={say('remove')}
          say={say}
          problems={{ conflict: 'last_way' }}
          onClose={() => setRemoving(undefined)}
          act={async () => asked.put(await call('remove_sign_in', { sign_in_id: removing.id }))}
        />
      )}
    </Card>
  )
}
