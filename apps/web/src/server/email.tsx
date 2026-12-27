import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { call, isRefused } from '../api.ts'
import { Button, Form, Problem, Switch, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

const TestEmail = ({ here: { say, me } }: Pick<Setting, 'here'>) => {
  const [to, setTo] = useState(me.email ?? '')
  const [told, setTold] = useState<{ sent: boolean; text: string }>()
  const doing = useDoing(say)
  const send = async () => {
    setTold(undefined)
    try {
      await call('send_test_email', { to })
      setTold({ sent: true, text: say('test_sent', { email: to }) })
    } catch (failure) {
      if (!isRefused(failure) || failure.refusal.error !== 'other_server_failed') throw failure
      setTold({ sent: false, text: say('test_failed', { message: failure.refusal.message ?? '' }) })
    }
  }

  return (
    <Form doing={doing} onSubmit={() => void doing.run(send)}>
      <TextField
        label={say('test_to')}
        type="email"
        value={to}
        onValue={setTo}
        required
        autocomplete="email"
      />
      <div class="buttons">
        <Button type="submit" busy={doing.busy}>
          {say('send_test')}
        </Button>
      </div>
      {told === undefined ? null : told.sent ? (
        <p role="status">{told.text}</p>
      ) : (
        <Problem>{told.text}</Problem>
      )}
    </Form>
  )
}

const MailServer = ({ here: { say }, settings, update, onDone }: Setting & { onDone: () => void }) => {
  const [before] = useState(settings)
  const [server, setServer] = useState(before.email_server ?? '')
  const [port, setPort] = useState(String(before.email_port ?? 587))
  const [user, setUser] = useState(before.email_user ?? '')
  const [password, setPassword] = useState('')
  const [sender, setSender] = useState(before.email_sender ?? '')
  const doing = useDoing(say)
  const dropsPassword = settings.email_password_saved && server.trim() !== settings.email_server
  const keepsPassword = settings.email_password_saved && server.trim() === settings.email_server
  const save = async () => {
    await update(
      {
        email_on: true,
        ...(server.trim() === before.email_server ? {} : { email_server: server }),
        ...(Number(port) === before.email_port ? {} : { email_port: Number(port) }),
        ...(user.trim() === (before.email_user ?? '') ? {} : { email_user: user }),
        ...(sender.trim() === before.email_sender ? {} : { email_sender: sender }),
      },
      password === '' ? {} : { email_password: password },
    )
    onDone()
  }

  return (
    <Form doing={doing} onSubmit={() => void doing.run(save, { conflict: 'not_complete' })}>
      <TextField
        label={say('mail_server')}
        value={server}
        onValue={setServer}
        required
        placeholder="smtp.example.org"
        autocomplete="off"
      />
      <TextField
        label={say('mail_port')}
        hint={say('mail_port_text')}
        type="number"
        min={1}
        max={65_535}
        value={port}
        onValue={setPort}
        required
        autocomplete="off"
      />
      <TextField
        label={say('mail_user')}
        hint={say('mail_user_text')}
        value={user}
        onValue={setUser}
        autocomplete="off"
      />
      <TextField
        label={say('mail_password')}
        hint={keepsPassword ? say('password_saved') : dropsPassword ? say('password_dropped') : undefined}
        required={dropsPassword && user.trim() !== ''}
        type="password"
        value={password}
        onValue={setPassword}
        autocomplete="off"
        maxLength={1000}
      />
      <TextField
        label={say('mail_sender')}
        value={sender}
        onValue={setSender}
        required
        placeholder="grotti@example.org"
        autocomplete="off"
      />
      <div class="buttons">
        <Button look="main" type="submit" busy={doing.busy}>
          {say('save')}
        </Button>
        <Button onClick={onDone}>{say('cancel')}</Button>
      </div>
    </Form>
  )
}

export const Email = (all: Setting) => {
  const {
    here: { say },
    settings,
    update,
  } = all
  const [isOpen, setOpen] = useState(false)
  const doing = useDoing(say)
  const turn = (on: boolean) => {
    if (on) setOpen(true)
    else void doing.run(() => update({ email_on: false })).then(() => setOpen(false))
  }

  return (
    <Card title={say('email')} text={say('email_text')}>
      <Switch label={say('email_on')} on={settings.email_on || isOpen} busy={doing.busy} onChange={turn} />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {isOpen ? <MailServer {...all} onDone={() => setOpen(false)} /> : null}
      {settings.email_on && !isOpen ? (
        <>
          <div class="row">
            <span class="grow">
              <strong>{settings.email_server}</strong>
              <small>{settings.email_sender}</small>
            </span>
            <Button onClick={() => setOpen(true)}>{say('change')}</Button>
          </div>
          <TestEmail here={all.here} />
        </>
      ) : null}
    </Card>
  )
}
