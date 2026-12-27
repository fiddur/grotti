import { useState } from 'preact/hooks'

import type { Outer } from '../here.ts'

import { ask } from '../api.ts'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Outside } from '../outside.tsx'
import { useDoing } from '../use.ts'
import { deviceName, isNumber, makePasskey, passkeyProblem } from './passkey.ts'

const Log = ({ command, title }: { command: string; title?: string }) => (
  <div class="log">
    {title === undefined ? null : <p>{title}</p>}
    <code>{command}</code>
  </div>
)

const Recover = ({ outer: { say } }: { outer: Outer }) => {
  const [code, setCode] = useState('')
  const doing = useDoing(say)
  const recover = async () => {
    await ask('POST', '/api/auth/recover', { code })
    location.assign('/account?add')
  }

  return (
    <Outside
      title={say('recover')}
      lead={
        <>
          <h1>{say('recover')}</h1>
          <p>{say('recover_text')}</p>
          <Log command="docker compose exec grotti node apps/backend/src/cli/setup-code.ts" />
        </>
      }
    >
      <Form doing={doing} onSubmit={() => void doing.run(recover, { not_allowed: 'wrong_code' })}>
        <TextField label={say('setup_code')} value={code} onValue={setCode} required autocomplete="off" />
        <Button look="main" type="submit" busy={doing.busy}>
          {say('use_code')}
        </Button>
      </Form>
    </Outside>
  )
}

const originIn = (address: string): string | undefined =>
  URL.canParse(address) && /^https?:$/.test(new URL(address).protocol) ? new URL(address).origin : undefined

const First = ({ outer: { say, lang } }: { outer: Outer }) => {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [address, setAddress] = useState(location.origin)
  const [written, setWritten] = useState(address)
  const doing = useDoing(say, passkeyProblem)
  const wanted = originIn(written)
  const isElsewhere = wanted !== undefined && wanted !== location.origin

  const start = async () => {
    await makePasskey({ for: 'setup', code, name, address: originIn(address) ?? address, lang }, deviceName())
    location.assign('/')
  }

  return (
    <Outside
      title={say('mill_running')}
      lead={
        <>
          <h1>{say('mill_running')}</h1>
          <p>{say('setup_text')}</p>
          <Log title={say('find_code')} command="docker compose logs grotti" />
        </>
      }
    >
      <Form
        doing={doing}
        onSubmit={() => {
          setWritten(address)
          const there = originIn(address)
          if (there !== undefined && there !== location.origin) return
          void doing.run(start, {
            not_allowed: 'wrong_code',
            conflict: 'set_up_already',
            bad_request: 'address_wrong',
          })
        }}
      >
        <TextField
          label={say('setup_code')}
          value={code}
          onValue={setCode}
          required
          autocomplete="off"
          placeholder="XXXX-XXXX"
        />
        <TextField label={say('your_name')} value={name} onValue={setName} required autocomplete="name" />
        <TextField
          label={say('server_address')}
          hint={say('server_address_text')}
          value={address}
          onValue={setAddress}
          onLeave={() => setWritten(address)}
          type="url"
          required
        />
        {isElsewhere ? (
          <>
            <Problem>{say('other_address')}</Problem>
            <a class="button main" href={`${wanted}/setup`}>
              {say('open_address', { address: wanted })}
            </a>
          </>
        ) : isNumber(location.hostname) ? (
          <Problem>{say('passkey_needs_name')}</Problem>
        ) : isSecureContext ? (
          <Button look="main" icon="key" type="submit" busy={doing.busy}>
            {say('create_and_start')}
          </Button>
        ) : (
          <Problem>{say('needs_https')}</Problem>
        )}
        <p class="hint">{say('setup_no_passwords')}</p>
      </Form>
    </Outside>
  )
}

export const Setup = ({ outer }: { outer: Outer }) =>
  outer.state.needs_setup ? <First outer={outer} /> : <Recover outer={outer} />
