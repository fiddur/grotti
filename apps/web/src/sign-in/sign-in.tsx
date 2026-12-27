import type { Say } from '@grotti/shared'

import { localPath, signInProblems } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { Outer } from '../here.ts'

import { Button, Form, Problem, TextField } from '../form.tsx'
import { Outside } from '../outside.tsx'
import { useDoing } from '../use.ts'
import { PasskeyPlace } from './passkey-place.tsx'
import { deviceName, makePasskey, passkeyProblem, signInWithPasskey } from './passkey.ts'
import { Providers } from './providers.tsx'

export const signInProblem = (say: Say): string | undefined => {
  const told = new URLSearchParams(location.search).get('problem')
  const problem = signInProblems.find((one) => one === told)

  return problem === undefined ? undefined : say(`problem_${problem}`)
}

const nextPage = (): string => localPath(new URLSearchParams(location.search).get('next'))

const hostOf = (address: string | null): string => (address === null ? location.host : new URL(address).host)

const SignInForm = ({ outer }: { outer: Outer }) => {
  const { say, lang, state } = outer
  const doing = useDoing(say, passkeyProblem)
  const [told] = useState(() => signInProblem(say))
  const signIn = async () => {
    await signInWithPasskey()
    location.assign(nextPage())
  }

  return (
    <>
      <div>
        <h1>{say('sign_in_to', { server: state.name })}</h1>
        <p class="soft">{hostOf(state.address)}</p>
      </div>
      {told === undefined || doing.problem !== undefined ? null : <Problem>{told}</Problem>}
      <Form
        doing={doing}
        onSubmit={() =>
          void doing.run(signIn, { not_found: 'passkey_unknown', not_allowed: 'account_paused' })
        }
      >
        <PasskeyPlace outer={outer}>
          <Button look="main" icon="key" type="submit" busy={doing.busy}>
            {say('sign_in_passkey')}
          </Button>
          <p class="hint">{say('sign_in_passkey_text')}</p>
        </PasskeyPlace>
      </Form>
      <Providers outer={outer} doing={doing} door={() => ({ for: 'sign_in', lang, next: nextPage() })} />
    </>
  )
}

const NewAccount = ({ outer }: { outer: Outer }) => {
  const { say, lang } = outer
  const [name, setName] = useState('')
  const doing = useDoing(say, passkeyProblem)
  const create = async () => {
    await makePasskey({ for: 'sign_up', name, lang }, deviceName())
    location.assign(nextPage())
  }

  return (
    <>
      <div>
        <h1>{say('make_account')}</h1>
        <p class="soft">{say('make_account_text')}</p>
      </div>
      <Form doing={doing} onSubmit={() => void doing.run(create, { not_allowed: 'problem_nobody_can_join' })}>
        <TextField
          label={say('your_name')}
          hint={say('others_see_name')}
          value={name}
          onValue={setName}
          required
          autocomplete="name"
        />
        <PasskeyPlace outer={outer}>
          <Button look="main" icon="key" type="submit" busy={doing.busy}>
            {say('create_passkey')}
          </Button>
        </PasskeyPlace>
      </Form>
      <Providers
        outer={outer}
        doing={doing}
        door={() => ({ for: 'sign_up', lang, ...(name.trim() === '' ? {} : { name }) })}
      />
    </>
  )
}

export const SignIn = ({ outer }: { outer: Outer }) => {
  const { say, state } = outer
  const [is_new, setNew] = useState(false)

  return (
    <Outside
      title={say(is_new ? 'make_account' : 'sign_in')}
      below={is_new ? undefined : <p>{say('new_here')}</p>}
    >
      {is_new ? <NewAccount outer={outer} /> : <SignInForm outer={outer} />}
      {state.anyone_can_join ? (
        <button type="button" class="as-link" onClick={() => setNew(!is_new)}>
          {say(is_new ? 'have_account' : 'make_account')}
        </button>
      ) : null}
    </Outside>
  )
}
