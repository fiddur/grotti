import type { AskingApp, ConnectAnswer, Reach, Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect, useState } from 'preact/hooks'

import { cleanReach, ReachForm } from '../account/reach-form.tsx'
import { api, statusOf } from '../api.ts'
import logo from '../assets/logo-on-dark.svg'
import { useTitle } from '../page.tsx'

type Asked = Extract<ConnectAnswer, { state: 'ask' }>

const Sheet = ({
  title,
  person,
  under,
  children,
}: {
  title: string
  person?: string
  under?: string
  children?: ComponentChildren
}) => {
  useTitle(title)

  return (
    <div class="asking">
      <header>
        <img src={logo} alt="Grotti" width="113" height="30" />
        {person === undefined ? null : (
          <span class="person">
            <span class="initial" aria-hidden="true">
              {person.slice(0, 1).toUpperCase()}
            </span>
            {person}
          </span>
        )}
      </header>
      <main class="sheet">
        <h1>{title}</h1>
        {children}
      </main>
      {under === undefined ? null : <p>{under}</p>}
    </div>
  )
}

const whereFrom = ({ address, described_by }: AskingApp, say: Say): string => {
  if (described_by === null) return address === null ? say('asks_from_device') : say('asks_from', { address })

  return address === null
    ? say('named_by_on_device', { address: described_by })
    : say('named_by', { address: described_by, back: address })
}

const Answers = ({
  yes,
  no,
  waiting,
  can_allow,
  decide,
}: {
  yes: string
  no: string
  waiting: boolean
  can_allow: boolean
  decide: (allowed: boolean) => void
}) => (
  <div class="answers">
    <button type="button" class="main" disabled={waiting || !can_allow} onClick={() => decide(true)}>
      {yes}
    </button>
    <button type="button" disabled={waiting} onClick={() => decide(false)}>
      {no}
    </button>
  </div>
)

const Asking = ({ asked, query, say }: { asked: Asked; query: string; say: Say }) => {
  const { app, person, asks, options } = asked
  const [reach, setReach] = useState<Reach>(asked.suggested)
  const [state, setState] = useState<'open' | 'waiting' | 'failed'>('open')

  const decide = (allowed: boolean) => {
    setState('waiting')
    api.decideConnectRequest({ query, reach: allowed ? cleanReach(reach) : null }).then(
      ({ url }) => location.assign(url),
      () => setState('failed'),
    )
  }
  const answers = (yes: string, no: string, can_allow: boolean) => (
    <>
      {state === 'failed' ? <p role="alert">{say('could_not_answer')}</p> : null}
      <Answers yes={yes} no={no} waiting={state === 'waiting'} can_allow={can_allow} decide={decide} />
    </>
  )

  if (app.kind === 'phone') {
    return (
      <Sheet title={say('sign_in_phone')} person={person} under={say('sign_in_phone_later')}>
        <p>{say('sign_in_phone_text', { device: app.name })}</p>
        <p>{say('only_if_you_started')}</p>
        {answers(say('sign_in'), say('not_now'), true)}
      </Sheet>
    )
  }

  return (
    <Sheet title={say('wants_to_use', { app: app.name })} person={person} under={say('nothing_else')}>
      <div>
        <p>{whereFrom(app, say)}</p>
        {app.address === null ? <p>{say('only_if_you_started')}</p> : null}
      </div>
      <ReachForm
        asks={asks}
        title={say('it_wants_to')}
        say={say}
        options={options}
        reach={reach}
        change={(changed) => setReach({ ...reach, ...changed })}
      />
      {answers(say('allow'), say('do_not_allow'), reach.rights.length > 0)}
    </Sheet>
  )
}

export const ConnectPage = ({ say }: { say: Say }) => {
  const query = location.search.slice(1)
  const [answer, setAnswer] = useState<ConnectAnswer | 'waiting' | 'failed'>('waiting')

  useEffect(() => {
    api.readConnectRequest(query).then(
      (read) => {
        setAnswer(read)
        if (read.state === 'back') location.replace(read.url)
      },
      (failure) => {
        if (statusOf(failure) !== 401) return setAnswer('failed')
        location.replace(`/sign-in?next=${encodeURIComponent(`/connect?${query}`)}`)
      },
    )
  }, [query])

  if (answer === 'waiting') return <div class="asking" aria-busy="true" />
  if (answer === 'failed') {
    return (
      <Sheet title={say('cannot_connect')}>
        <p role="alert">{say('could_not_ask')}</p>
      </Sheet>
    )
  }
  if (answer.state === 'back') return <Sheet title={say('going_back')} />
  if (answer.state === 'problem') {
    return (
      <Sheet title={say('cannot_connect')}>
        <p role="alert">{say(answer.problem)}</p>
      </Sheet>
    )
  }

  return <Asking asked={answer} query={query} say={say} />
}
