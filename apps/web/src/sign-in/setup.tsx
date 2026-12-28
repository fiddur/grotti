import { isNumber, moveTo } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { Outer } from '../here.ts'

import { ask } from '../api.ts'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { LanguagePicker } from '../language-picker.tsx'
import { newLang } from '../language.ts'
import { Outside } from '../outside.tsx'
import { useDoing } from '../use.ts'
import { deviceName, makePasskey, passkeyProblem } from './passkey.ts'

const Log = ({ command, title }: { command: string; title?: string }) => (
  <div class="log">
    {title === undefined ? null : <p>{title}</p>}
    <code>{command}</code>
  </div>
)

const Recover = ({ outer }: { outer: Outer }) => {
  const { state, say } = outer
  const [code, setCode] = useState('')
  const doing = useDoing(say)
  const { address } = state
  const move = moveTo(location, address === null ? null : new URL(address))
  const isMoving = move === 'moves' || move === 'moves_with_passkeys'
  const recover = async () => {
    await ask('POST', '/api/auth/recover', { code, address: isMoving ? location.origin : undefined })
    location.assign('/account?add')
  }

  return (
    <Outside
      title={say('recover')}
      below={
        <div class="links">
          <LanguagePicker outer={outer} />
        </div>
      }
      lead={
        <>
          <h1>{say('recover')}</h1>
          <p>{say('recover_text')}</p>
          <Log command="docker compose exec grotti node apps/backend/src/cli/setup-code.ts" />
        </>
      }
    >
      <Form doing={doing} onSubmit={() => void doing.run(recover, { not_allowed: 'wrong_code' })}>
        {address !== null && move !== 'stays' ? (
          <>
            <Problem>
              {isMoving
                ? say(move === 'moves' ? 'moves_here' : 'moves_here_with_passkeys', {
                    address,
                    here: location.origin,
                  })
                : `${say('cannot_move_here', { address })} ${say(move)}`}
            </Problem>
            <a class="button" href={`${address}/setup`}>
              {say('open_address', { address })}
            </a>
          </>
        ) : null}
        <TextField label={say('setup_code')} value={code} onValue={setCode} required autocomplete="off" />
        <Button look="main" type="submit" busy={doing.busy}>
          {say(isMoving ? 'use_code_and_move' : 'use_code')}
        </Button>
      </Form>
    </Outside>
  )
}

const First = ({ outer }: { outer: Outer }) => {
  const { say } = outer
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const doing = useDoing(say, passkeyProblem)

  const start = async () => {
    await makePasskey({ for: 'setup', code, name, address: location.origin, ...newLang() }, deviceName())
    location.assign('/')
  }

  return (
    <Outside
      title={say('mill_running')}
      below={
        <div class="links">
          <LanguagePicker outer={outer} />
        </div>
      }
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
        onSubmit={() => void doing.run(start, { not_allowed: 'wrong_code', conflict: 'set_up_already' })}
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
        {isNumber(location.hostname) ? (
          <Problem>{say('passkey_needs_name')}</Problem>
        ) : isSecureContext ? (
          <>
            <p class="hint">{say('passkeys_stay_here', { host: location.hostname })}</p>
            <Button look="main" icon="key" type="submit" busy={doing.busy}>
              {say('create_and_start')}
            </Button>
          </>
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
