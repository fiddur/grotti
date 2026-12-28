import type { Say, VersionInfo } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { call } from '../api.ts'
import logo from '../assets/logo-on-dark.svg'
import { Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { isAndroid, OpenApp } from '../open-app.tsx'
import { useTitle } from '../page.tsx'
import { Qr } from '../qr.tsx'
import { useToken } from '../sign-in/token.ts'
import { type Answer, useAnswer } from '../use.ts'

const steps = [
  ['app_open_file', 'app_open_file_text'],
  ['app_connect', isAndroid ? 'app_connect_text' : 'app_connect_scan'],
  ['app_by_itself', 'app_by_itself_text'],
] as const

const megabytes = (bytes: number) => String(Math.max(1, Math.round(bytes / 1_000_000)))

const Offer = ({ say, server, answer }: { say: Say; server: string; answer: Answer<VersionInfo> }) => {
  if (answer.state === 'waiting') return null
  if (answer.state === 'failed') return <Problem>{say('app_failed')}</Problem>

  const { android_app, version } = answer.value
  if (android_app === null) return <p class="lead">{say('app_missing')}</p>

  return (
    <>
      {isAndroid ? null : (
        <div class="scan">
          <Qr text={`${server}/app`} label={say('app_qr')} />
          <p class="soft">{say('app_qr_text')}</p>
        </div>
      )}
      <div class="download">
        <a class="button main" href="/app/grotti.apk" download="grotti.apk">
          <Icon name="download" />
          {say('app_download')}
        </a>
        <p>{say('app_version', { version, size: megabytes(android_app.size) })}</p>
      </div>
      <ol class="steps">
        {steps.map(([title, text]) => (
          <li key={title}>
            <div>
              <strong>{say(title)}</strong>
              <p>{say(text)}</p>
              {title === 'app_connect' && isAndroid ? (
                <OpenApp say={say} server={server} look="plain" />
              ) : null}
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
  is_on_the_way = false,
  children,
}: {
  title: string
  lead: string | null
  say: Say
  is_on_the_way?: boolean
  children: ComponentChildren
}) => {
  useTitle(title)

  return (
    <div class="alone">
      <header>
        <img src={logo} alt="Grotti" width="128" height="34" />
        <h1>{title}</h1>
        {lead === null ? null : <p>{lead}</p>}
      </header>
      <main>
        {children}
        {is_on_the_way ? null : (
          <a class="aside" href="/">
            {say('stay_in_browser')}
          </a>
        )}
      </main>
    </div>
  )
}

export const AppPage = ({ say, server }: { say: Say; server: string }) => {
  const { answer } = useAnswer(() => call('get_version', {}))
  const offered = answer.state === 'ready' && answer.value.android_app !== null
  const from = say('app_from', { host: location.host })

  return (
    <Alone title={say('app_title')} lead={offered ? from : null} say={say}>
      <Offer say={say} server={server} answer={answer} />
    </Alone>
  )
}

export const AppLinkPage = ({ say, server }: { say: Say; server: string }) => (
  <Alone
    title={say('app_scan_title')}
    lead={isAndroid ? `${say('app_scan_text')} ${say('app_scan_open')}` : say('app_scan_text')}
    say={say}
  >
    {isAndroid ? <OpenApp say={say} server={server} /> : null}
    <a class={isAndroid ? 'button plain' : 'button main'} href="/app">
      {say('app_get_first')}
    </a>
  </Alone>
)

const answered = (): string => location.hash.slice(1)

export const AppByggvirPage = ({ say, server }: { say: Say; server: string }) => {
  const byggvir = new URLSearchParams(useToken(answered))

  return (
    <Alone title={say('app_byggvir_title')} lead={say('app_byggvir_text')} say={say} is_on_the_way>
      <OpenApp say={say} server={server} byggvir={byggvir} />
    </Alone>
  )
}
