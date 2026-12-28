import type { Say } from '@grotti/shared'

import { useState } from 'preact/hooks'

import { call, type Problems } from '../api.ts'
import { Button, Form, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useDoing } from '../use.ts'

const problems: Problems = {
  bad_request: 'ica_no_number',
  not_allowed: 'ica_wrong',
  too_many: 'ica_too_many',
  conflict: 'ica_off',
  other_server_failed: 'ica_failed',
}

export const IcaSignIn = ({
  say,
  onSignedIn,
  onCancel,
}: {
  say: Say
  onSignedIn: () => Promise<unknown>
  onCancel: () => void
}) => {
  const [personal_number, setNumber] = useState('')
  const [password, setPassword] = useState('')
  const doing = useDoing(say)
  const signIn = () =>
    void doing.run(async () => {
      await call('connect_ica', { personal_number, password })
      await onSignedIn()
    }, problems)

  return (
    <Form doing={doing} onSubmit={signIn}>
      <TextField
        label={say('ica_personal_number')}
        value={personal_number}
        onValue={setNumber}
        required
        placeholder={say('ica_personal_number_example')}
        inputMode="numeric"
        autocomplete="off"
        maxLength={13}
      />
      <TextField
        label={say('ica_password')}
        hint={say('ica_password_text')}
        value={password}
        onValue={setPassword}
        required
        type="password"
        autocomplete="off"
      />
      <div class="points">
        <div>
          <Icon name="lock" />
          <p>{say('ica_password_once')}</p>
        </div>
      </div>
      <div class="buttons">
        <Button look="main" type="submit" busy={doing.busy}>
          {say('ica_sign_in')}
        </Button>
        <Button onClick={onCancel}>{say('cancel')}</Button>
      </div>
      <p class="hint">{say('ica_not_official')}</p>
    </Form>
  )
}
