import type { Entered, InviteOffer, Me } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Outer, Words } from '../here.ts'

import { ask, call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { Button, Form, TextField } from '../form.tsx'
import { INVITATION, keepHousehold } from '../here.ts'
import { Icon } from '../icons.tsx'
import { Outside } from '../outside.tsx'
import { useAnswer, useDoing } from '../use.ts'
import { PasskeyPlace } from './passkey-place.tsx'
import { deviceName, makePasskey, passkeyProblem } from './passkey.ts'
import { Providers } from './providers.tsx'

const ANDROID_APP = 'io.github.fiddur.grotti'

const tokenHere = (): string => {
  const token = location.hash.slice(1)
  if (token === '') return sessionStorage.getItem(INVITATION) ?? ''
  sessionStorage.setItem(INVITATION, token)

  return token
}

const enter = ({ household_id }: Pick<Entered, 'household_id'>): void => {
  sessionStorage.removeItem(INVITATION)
  if (household_id !== null) keepHousehold(household_id)
  location.assign('/')
}

const whatIsGiven = ({ say }: Words, { to, name, item_count }: InviteOffer): string => {
  if (to === 'household') return say('join_household_text')
  if (to === 'server') return say('join_server_text')

  return item_count === null || item_count < 2
    ? say('join_list_text', { name })
    : say('join_list_count_text', { name, count: item_count })
}

const Offer = ({ outer, offer, who }: { outer: Outer; offer: InviteOffer; who: string }) => (
  <div class="offer">
    {offer.made_by === null ? null : <Avatar person={offer.made_by} />}
    <div>
      <h1>{outer.say(`join_${offer.to}`, { who, name: offer.name })}</h1>
      <p class="soft">{whatIsGiven(outer, offer)}</p>
    </div>
  </div>
)

const JoinSignedIn = ({ outer: { say }, token, me }: { outer: Outer; token: string; me: Me }) => {
  const doing = useDoing(say)
  const join = async () => enter(await call('accept_invite', { token }))
  const signOut = async () => {
    await ask('POST', '/api/auth/sign-out', {})
    location.reload()
  }

  return (
    <Form doing={doing} onSubmit={() => void doing.run(join, { not_found: 'problem_invite_gone' })}>
      <Button look="main" type="submit" busy={doing.busy}>
        {say('join_as', { name: me.name })}
      </Button>
      <button type="button" class="as-link" onClick={() => void doing.run(signOut)}>
        {say('not_you')}
      </button>
    </Form>
  )
}

const JoinAsNew = ({ outer, token, who }: { outer: Outer; token: string; who: string }) => {
  const { say, lang } = outer
  const [name, setName] = useState('')
  const doing = useDoing(say, passkeyProblem)
  const join = async () => {
    enter(await makePasskey({ for: 'join', token, name, lang }, deviceName()))
  }

  return (
    <>
      <Form
        doing={doing}
        onSubmit={() =>
          void doing.run(join, { not_found: 'problem_invite_gone', not_allowed: 'problem_nobody_can_join' })
        }
      >
        <TextField
          label={say('your_name')}
          hint={say('join_name_text', { who })}
          value={name}
          onValue={setName}
          required
          autocomplete="name"
        />
        <PasskeyPlace outer={outer}>
          <Button look="main" icon="key" type="submit" busy={doing.busy}>
            {say('join_passkey')}
          </Button>
          <p class="hint">{say('join_passkey_text')}</p>
        </PasskeyPlace>
      </Form>
      <Providers
        outer={outer}
        doing={doing}
        door={() => ({ for: 'join', token, lang, ...(name.trim() === '' ? {} : { name }) })}
      />
      <a class="centered" href="/sign-in?next=/join">
        {say('have_account')}
      </a>
    </>
  )
}

const OpenInApp = ({ outer: { say, state }, token }: { outer: Outer; token: string }) => {
  if (!state.offers_android_app || !navigator.userAgent.includes('Android')) return null
  const address = encodeURIComponent(state.address ?? location.origin)
  const intent = `intent://join?address=${address}&token=${token}#Intent;scheme=grotti;package=${ANDROID_APP};end`

  return (
    <p class="in-app">
      <Icon name="phone" />
      <span>{say('on_android')}</span>
      <a href={intent}>{say('open_in_app')}</a>
    </p>
  )
}

export const Join = ({ outer, me }: { outer: Outer; me: Me | undefined }) => {
  const { say } = outer
  const [token] = useState(tokenHere)
  const { answer } = useAnswer(() => call('read_invite', { token }), [token])

  if (answer.state === 'failed') {
    return (
      <Outside title={say('invite_gone')}>
        <h1>{say('invite_gone')}</h1>
        <p>{say('invite_gone_text')}</p>
        <a href="/">{say('to_start')}</a>
      </Outside>
    )
  }
  if (answer.state === 'waiting') {
    return (
      <Outside title={say('use_invitation')}>
        <p class="soft">{say('waiting')}</p>
      </Outside>
    )
  }
  const offer = answer.value
  const who = offer.made_by?.name ?? say('someone')

  return (
    <Outside
      title={say(`join_${offer.to}`, { who, name: offer.name })}
      below={<OpenInApp outer={outer} token={token} />}
    >
      <Offer outer={outer} offer={offer} who={who} />
      {me === undefined ? (
        <JoinAsNew outer={outer} token={token} who={who} />
      ) : (
        <JoinSignedIn outer={outer} token={token} me={me} />
      )}
    </Outside>
  )
}
