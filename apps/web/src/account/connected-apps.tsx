import type { ConnectedApp, Lang, Say } from '@grotti/shared'

import { useCallback, useRef, useState } from 'preact/hooks'

import type { IconName } from '../icons.tsx'

import { api, call } from '../api.ts'
import { focusNow } from '../focus-now.ts'
import { Icon } from '../icons.tsx'
import { useAnswer } from '../use-answer.ts'
import { CopyField } from './copy-field.tsx'
import { summaryOf } from './summary.ts'

const icons: Record<ConnectedApp['kind'], IconName> = {
  app: 'app',
  assistant: 'assistant',
  phone: 'phone',
  key: 'key',
}

const Row = ({ app, lang, say, gone }: { app: ConnectedApp; lang: Lang; say: Say; gone: () => void }) => {
  const [state, setState] = useState<'still' | 'sure' | 'waiting' | 'failed'>('still')
  const remove = () => {
    setState('waiting')
    call('disconnect_app', { app_id: app.id }).then(gone, () => setState('failed'))
  }
  const end = say(app.kind === 'phone' ? 'sign_out' : 'remove')

  return (
    <li>
      <Icon name={icons[app.kind]} />
      <div class="grow">
        <strong>{app.name}</strong>
        <small>
          {state === 'sure' || state === 'waiting' ? say('stops_at_once') : summaryOf(app, lang, say)}
        </small>
        {state === 'failed' ? (
          <small class="warning" role="alert">
            {say('could_not_save')}
          </small>
        ) : null}
      </div>
      {state === 'sure' || state === 'waiting' ? (
        <div class="buttons">
          <button type="button" class="danger" disabled={state === 'waiting'} onClick={remove}>
            {end}
          </button>
          <button
            type="button"
            ref={focusNow}
            disabled={state === 'waiting'}
            onClick={() => setState('still')}
          >
            {say('keep')}
          </button>
        </div>
      ) : (
        <div class="buttons">
          {app.kind === 'phone' ? null : (
            <a class="button" href={`/account/apps/${app.id}`} aria-label={`${say('change')} ${app.name}`}>
              {say('change')}
            </a>
          )}
          <button type="button" onClick={() => setState('sure')} aria-label={`${end} ${app.name}`}>
            {end}
          </button>
        </div>
      )}
    </li>
  )
}

const Connected = ({
  answer: [{ apps }, { address, mcp_on, keys_on }, { source_url }],
  lang,
  say,
  gone,
}: {
  answer: [
    Awaited<ReturnType<typeof call<'list_connected_apps'>>>,
    Awaited<ReturnType<typeof call<'get_app_options'>>>,
    Awaited<ReturnType<typeof api.getVersion>>,
  ]
  lang: Lang
  say: Say
  gone: () => void
}) => (
  <>
    {mcp_on ? (
      <CopyField label={say('mcp_address')} value={`${address ?? location.origin}/mcp`} say={say} />
    ) : null}
    {apps.length === 0 ? null : (
      <ul class="rows">
        {apps.map((app) => (
          <Row key={app.id} app={app} lang={lang} say={say} gone={gone} />
        ))}
      </ul>
    )}
    <div class="buttons">
      {keys_on ? (
        <a class="button" href="/account/apps/new">
          <Icon name="plus" />
          {say('new_key')}
        </a>
      ) : null}
      <a class="quiet" href={`${source_url}/blob/main/docs/API.md`}>
        {say('api_reference')}
      </a>
    </div>
  </>
)

export const ConnectedApps = ({ lang, say }: { lang: Lang; say: Say }) => {
  const title = useRef<HTMLHeadingElement>(null)
  const [round, setRound] = useState(0)
  const ask = useCallback(
    () => Promise.all([call('list_connected_apps', {}), call('get_app_options', {}), api.getVersion()]),
    [round],
  )
  const answer = useAnswer(ask)

  return (
    <section class="card">
      <div>
        <h2 tabIndex={-1} ref={title}>
          {say('assistants_and_apps')}
        </h2>
        <p class="soft">{say('assistants_and_apps_text')}</p>
      </div>
      {answer.state === 'failed' ? <p role="alert">{say('could_not_load')}</p> : null}
      {answer.state === 'ready' ? (
        <Connected
          answer={answer.value}
          lang={lang}
          say={say}
          gone={() => {
            title.current?.focus()
            setRound(round + 1)
          }}
        />
      ) : null}
    </section>
  )
}
