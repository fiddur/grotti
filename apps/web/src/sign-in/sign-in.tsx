import { localPath } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { Outer } from '../here.ts'

import { Button, Form, Problem, TextField } from '../form.tsx'
import { LanguagePicker } from '../language-picker.tsx'
import { newLang } from '../language.ts'
import { Outside } from '../outside.tsx'
import { LegalLinks } from '../pages/legal.tsx'
import { useDoing } from '../use.ts'
import { PasskeyPlace } from './passkey-place.tsx'
import { deviceName, makePasskey, passkeyProblem, signInWithPasskey } from './passkey.ts'
import { Providers } from './providers.tsx'
import { signInProblem } from './told.ts'

const nextPage = (): string => localPath(new URLSearchParams(location.search).get('next'))

const hostOf = (address: string | null): string => (address === null ? location.host : new URL(address).host)

const SignInForm = ({ outer }: { outer: Outer }) => {
  const { say, state } = outer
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
      <Providers
        outer={outer}
        doing={doing}
        door={() => ({ for: 'sign_in', ...newLang(), next: nextPage() })}
      />
    </>
  )
}

const NewAccount = ({ outer }: { outer: Outer }) => {
  const { say } = outer
  const [name, setName] = useState('')
  const doing = useDoing(say, passkeyProblem)
  const create = async () => {
    await makePasskey({ for: 'sign_up', name, ...newLang() }, deviceName())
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
        door={() => ({
          for: 'sign_up',
          ...newLang(),
          next: nextPage(),
          ...(name.trim() === '' ? {} : { name }),
        })}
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
      below={
        <>
          {is_new ? null : <p>{say('new_here')}</p>}
          <div class="links">
            <LegalLinks say={say} />
            <LanguagePicker outer={outer} />
          </div>
        </>
      }
    >
      {is_new ? <NewAccount outer={outer} /> : <SignInForm outer={outer} />}
      {state.who_can_join === 'anyone' ? (
        <button type="button" class="as-link" onClick={() => setNew(!is_new)}>
          {say(is_new ? 'have_account' : 'make_account')}
        </button>
      ) : null}
    </Outside>
  )
}
