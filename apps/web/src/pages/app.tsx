import type { Say, VersionInfo } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { api } from '../api.ts'
import logo from '../assets/logo-on-dark.svg'
import { Icon } from '../icons.tsx'
import { Page } from '../page.tsx'
import { type Answer, useAnswer } from '../use-answer.ts'

const steps = [
  ['app_open_file', 'app_open_file_text'],
  ['app_connect', 'app_connect_text'],
  ['app_by_itself', 'app_by_itself_text'],
] as const

const megabytes = (bytes: number) => String(Math.max(1, Math.round(bytes / 1_000_000)))

const Offer = ({ say, answer }: { say: Say; answer: Answer<VersionInfo> }) => {
  if (answer.state === 'waiting') return null
  if (answer.state === 'failed') return <p role="alert">{say('app_failed')}</p>

  const { android_app, version } = answer.value
  if (android_app === null) return <p class="lead">{say('app_missing')}</p>

  return (
    <>
      <div class="offer">
        <a class="button" href="/app/grotti.apk" download="grotti.apk">
          <Icon name="download" />
          {say('app_download')}
        </a>
        <p>
          {say('app_version').replace('{version}', version).replace('{size}', megabytes(android_app.size))}
        </p>
      </div>
      <ol class="steps">
        {steps.map(([title, text]) => (
          <li key={title}>
            <div>
              <strong>{say(title)}</strong>
              <p>{say(text).replace('{address}', window.location.origin)}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}

const Alone = ({
  title,
  lead,
  say,
  children,
}: {
  title: string
  lead: string | null
  say: Say
  children: ComponentChildren
}) => (
  <div class="alone">
    <header>
      <img src={logo} alt="Grotti" width="128" height="34" />
      <Page title={title}>{lead === null ? null : <p>{lead}</p>}</Page>
    </header>
    <main>
      {children}
      <a class="aside" href="/">
        {say('stay_in_browser')}
      </a>
    </main>
  </div>
)

export const AppPage = ({ say }: { say: Say }) => {
  const answer = useAnswer(api.getVersion)
  const offered = answer.state === 'ready' && answer.value.android_app !== null
  const from = say('app_from').replace('{host}', window.location.host)

  return (
    <Alone title={say('app_title')} lead={offered ? from : null} say={say}>
      <Offer say={say} answer={answer} />
    </Alone>
  )
}

export const AppLinkPage = ({ say }: { say: Say }) => (
  <Alone title={say('app_scan_title')} lead={say('app_scan_text')} say={say}>
    <a class="button" href="/app">
      {say('app_get_first')}
    </a>
  </Alone>
)
