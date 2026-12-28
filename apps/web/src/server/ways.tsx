import type { ProviderKey } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { CopyField } from '../copy.tsx'
import { Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

const turningOff = { conflict: 'lock_yourself_out' } as const

const settingUp = { conflict: 'not_complete' } as const

const addressOf = ({ address }: Setting['settings']): string => address ?? location.origin

const RedirectAddress = ({ here: { say }, settings, of }: Setting & { of: ProviderKey }) => (
  <CopyField
    label={say('redirect_address')}
    text={`${addressOf(settings)}/api/auth/${of}/callback`}
    say={say}
  />
)

const SecretField = ({
  here: { say },
  isSaved,
  value,
  onValue,
}: Setting & { isSaved: boolean; value: string; onValue: (value: string) => void }) => (
  <TextField
    label={say('client_secret')}
    hint={isSaved ? say('secret_saved') : undefined}
    type="password"
    value={value}
    onValue={onValue}
    required={!isSaved}
    autocomplete="off"
    maxLength={1000}
  />
)

const SetUpGoogle = (all: Setting & { onClose: () => void }) => {
  const {
    here: { say },
    settings,
    updateSeen,
    onClose,
  } = all
  const [before] = useState(settings)
  const [client_id, setClientId] = useState(before.google_client_id ?? '')
  const [secret, setSecret] = useState('')
  const doing = useDoing(say)
  const save = async () => {
    const isSaved = await updateSeen(
      before,
      { google_on: true, google_client_id: client_id },
      secret === '' ? {} : { google_client_secret: secret },
    )
    if (isSaved) onClose()
    else doing.setProblem(say('changed_meanwhile'))
  }

  return (
    <Dialog title="Google" say={say} onClose={onClose}>
      <RedirectAddress {...all} of="google" />
      <CopyField label={say('privacy_address')} text={`${addressOf(settings)}/privacy`} say={say} />
      <CopyField label={say('terms_address')} text={`${addressOf(settings)}/terms`} say={say} />
      <Form doing={doing} onSubmit={() => void doing.run(save, settingUp)}>
        <TextField
          label={say('client_id')}
          value={client_id}
          onValue={setClientId}
          required
          autocomplete="off"
        />
        <SecretField {...all} isSaved={settings.google_secret_saved} value={secret} onValue={setSecret} />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy}>
            {say(settings.google_on ? 'save' : 'turn_on')}
          </Button>
        </div>
      </Form>
    </Dialog>
  )
}

const SetUpOidc = (all: Setting & { onClose: () => void }) => {
  const {
    here: { say },
    settings,
    updateSeen,
    onClose,
  } = all
  const [before] = useState(settings)
  const [name, setName] = useState(before.oidc_name ?? '')
  const [address, setAddress] = useState(before.oidc_address ?? '')
  const [client_id, setClientId] = useState(before.oidc_client_id ?? '')
  const [secret, setSecret] = useState('')
  const doing = useDoing(say)
  const save = async () => {
    const isSaved = await updateSeen(
      before,
      {
        oidc_on: true,
        oidc_name: name,
        oidc_address: address.trim(),
        oidc_client_id: client_id,
      },
      secret === '' ? {} : { oidc_client_secret: secret },
    )
    if (isSaved) onClose()
    else doing.setProblem(say('changed_meanwhile'))
  }

  return (
    <Dialog title={say('oidc')} say={say} onClose={onClose}>
      <RedirectAddress {...all} of="oidc" />
      <Form doing={doing} onSubmit={() => void doing.run(save, settingUp)}>
        <TextField
          label={say('oidc_name')}
          value={name}
          onValue={setName}
          required
          maxLength={100}
          placeholder="Pocket ID"
          autocomplete="off"
        />
        <TextField
          label={say('oidc_address')}
          type="url"
          value={address}
          onValue={setAddress}
          required
          maxLength={300}
          placeholder="https://id.example.org"
          autocomplete="off"
        />
        <TextField
          label={say('client_id')}
          value={client_id}
          onValue={setClientId}
          required
          autocomplete="off"
        />
        <SecretField
          {...all}
          isSaved={settings.oidc_secret_saved && address.trim() === settings.oidc_address}
          value={secret}
          onValue={setSecret}
        />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy}>
            {say(settings.oidc_on ? 'save' : 'turn_on')}
          </Button>
        </div>
      </Form>
    </Dialog>
  )
}

export const WaysToSignIn = (all: Setting) => {
  const {
    here: { say },
    settings,
    update,
  } = all
  const [chosen, setChosen] = useState<ProviderKey>()
  const doing = useDoing(say)
  const { google_on, oidc_on, oidc_name, oidc_address } = settings
  const rows = [
    { key: 'google', name: 'Google', text: say('google_text'), on: google_on, off: { google_on: false } },
    {
      key: 'oidc',
      name: say('oidc'),
      text:
        oidc_on && oidc_name !== null && oidc_address !== null
          ? say('oidc_shown', { name: oidc_name, address: oidc_address })
          : say('oidc_text'),
      on: oidc_on,
      off: { oidc_on: false },
    },
  ] as const

  return (
    <Card title={say('ways')}>
      <ul class="rows">
        <li>
          <Icon name="key" />
          <span class="grow">
            <strong>{say('passkey')}</strong>
            <small>{say('passkey_text')}</small>
          </span>
          <small>{say('always_on')}</small>
        </li>
        {rows.map(({ key, name, text, on, off }) => (
          <li key={key}>
            <Icon name="household" />
            <span class="grow">
              <strong>{name}</strong>
              <small>{text}</small>
            </span>
            <span class="buttons">
              <Button onClick={() => setChosen(key)}>{say(on ? 'change' : 'set_up')}</Button>
              {on ? (
                <Button busy={doing.busy} onClick={() => void doing.run(() => update(off), turningOff)}>
                  {say('turn_off')}
                </Button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {chosen === 'google' ? <SetUpGoogle {...all} onClose={() => setChosen(undefined)} /> : null}
      {chosen === 'oidc' ? <SetUpOidc {...all} onClose={() => setChosen(undefined)} /> : null}
    </Card>
  )
}
