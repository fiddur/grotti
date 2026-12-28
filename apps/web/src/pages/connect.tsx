import type {
  AskingApp,
  ConnectAnswer,
  ConnectBack,
  ConnectDecision,
  Person,
  Reach,
  Say,
} from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect, useState } from 'preact/hooks'

import { cleanReach, ReachForm } from '../account/reach-form.tsx'
import { ask, codeOf } from '../api.ts'
import logo from '../assets/logo-on-dark.svg'
import { Avatar } from '../avatar.tsx'
import { focusNow } from '../focus-now.ts'
import { Button, Problem } from '../form.tsx'
import { useTitle } from '../page.tsx'

const readRequest = (query: string) => ask<ConnectAnswer>('GET', `/oauth/request?${query}`)

const decideRequest = (decision: ConnectDecision) => ask<ConnectBack>('POST', '/oauth/decision', decision)

type Asked = Extract<ConnectAnswer, { state: 'ask' }>

const Sheet = ({
  title,
  person,
  under,
  children,
}: {
  title: string
  person?: Person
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
            <Avatar person={person} />
            {person.name}
          </span>
        )}
      </header>
      <main class="sheet">
        <h1 key={title} tabIndex={-1} ref={focusNow}>
          {title}
        </h1>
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
    <Button look="main" busy={waiting} off={!can_allow} onClick={() => decide(true)}>
      {yes}
    </Button>
    <Button busy={waiting} onClick={() => decide(false)}>
      {no}
    </Button>
  </div>
)

const signIn = (query: string) => location.replace(`/sign-in?next=${encodeURIComponent(`/connect?${query}`)}`)

const WayBack = ({ app, url, say }: { app: AskingApp; url: string; say: Say }) => (
  <div class="buttons">
    <a class="button plain" href={url}>
      {app.address === null ? say('back_to_app') : say('back_to', { address: app.address })}
    </a>
  </div>
)

const Asking = ({
  asked,
  person,
  query,
  say,
  is_outdated,
  outdated,
}: {
  asked: Asked
  person: Person
  query: string
  say: Say
  is_outdated: boolean
  outdated: () => void
}) => {
  const { app, asks, options } = asked
  const [reach, setReach] = useState<Reach>(asked.suggested)
  const [state, setState] = useState<'open' | 'waiting' | 'failed' | { url: string }>('open')

  const decide = (allowed: boolean) => {
    setState('waiting')
    decideRequest({ query, reach: allowed ? cleanReach(reach) : null }).then(
      ({ url }) => {
        setState({ url })
        location.assign(url)
      },
      (failure) => {
        const code = codeOf(failure)
        if (code === 'not_signed_in') signIn(query)
        else if (code === 'bad_request' || code === 'not_allowed' || code === 'not_found') outdated()
        else setState('failed')
      },
    )
  }
  if (typeof state === 'object') {
    return (
      <Sheet title={say('going_back')} person={person}>
        <p role="status">{say('going_back_text')}</p>
        <WayBack app={app} url={state.url} say={say} />
      </Sheet>
    )
  }

  const answers = (yes: string, no: string, can_allow: boolean) => (
    <>
      {state === 'failed' ? <Problem>{say('could_not_answer')}</Problem> : null}
      <Answers yes={yes} no={no} waiting={state === 'waiting'} can_allow={can_allow} decide={decide} />
    </>
  )

  const sees_everyone = reach.rights.includes('server:write')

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
    <Sheet
      title={say('wants_to_use', { app: app.name })}
      person={person}
      under={`${say(sees_everyone ? 'sees_everyone' : 'nothing_else')} ${say('works_through_you')}`}
    >
      {is_outdated ? <Problem>{say('choices_changed')}</Problem> : null}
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

export const ConnectPage = ({ say, me }: { say: Say; me: Person }) => {
  const query = location.search.slice(1)
  const [answer, setAnswer] = useState<ConnectAnswer | 'waiting' | 'failed'>('waiting')
  const [round, setRound] = useState(0)

  useEffect(() => {
    readRequest(query).then(setAnswer, (failure) => {
      if (codeOf(failure) === 'not_signed_in') signIn(query)
      else setAnswer('failed')
    })
  }, [query, round])

  if (answer === 'waiting') return <div class="asking" aria-busy="true" />
  if (answer === 'failed') {
    return (
      <Sheet title={say('cannot_connect')}>
        <p role="alert">{say('could_not_ask')}</p>
      </Sheet>
    )
  }
  if (answer.state === 'back') {
    return (
      <Sheet title={say('cannot_connect')}>
        <p role="alert">{say(answer.because, { app: answer.app.name })}</p>
        <WayBack app={answer.app} url={answer.url} say={say} />
      </Sheet>
    )
  }
  if (answer.state === 'problem') {
    return (
      <Sheet title={say('cannot_connect')}>
        <p role="alert">{say(answer.problem)}</p>
      </Sheet>
    )
  }

  return (
    <Asking
      asked={answer}
      person={me}
      query={query}
      say={say}
      is_outdated={round > 0}
      outdated={() => {
        setAnswer('waiting')
        setRound(round + 1)
      }}
    />
  )
}
