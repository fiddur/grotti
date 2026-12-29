import type { ConnectedApp, Lang, Say } from '@grotti/shared'

import { useRef, useState } from 'preact/hooks'

import type { IconName } from '../icons.tsx'

import { call } from '../api.ts'
import { CopyField } from '../copy.tsx'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useAnswer } from '../use.ts'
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
    <li data-still={`app ${app.id}`}>
      <Icon name={icons[app.kind]} />
      <div class="grow">
        <strong>{app.name}</strong>
        <small>
          {state === 'sure' || state === 'waiting' ? say('stops_at_once') : summaryOf(app, lang, say)}
        </small>
        {state === 'failed' ? <Problem>{say('could_not_save')}</Problem> : null}
      </div>
      {state === 'sure' || state === 'waiting' ? (
        <div class="buttons">
          <Button look="danger" busy={state === 'waiting'} onClick={remove}>
            {end}
          </Button>
          <Button focused busy={state === 'waiting'} onClick={() => setState('still')}>
            {say('keep')}
          </Button>
        </div>
      ) : (
        <div class="buttons">
          {app.kind === 'phone' ? null : (
            <a
              class="button plain"
              href={`/account/apps/${app.id}`}
              aria-label={`${say('change')} ${app.name}`}
            >
              {say('change')}
            </a>
          )}
          <Button onClick={() => setState('sure')} label={`${end} ${app.name}`}>
            {end}
          </Button>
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
    Awaited<ReturnType<typeof call<'get_version'>>>,
  ]
  lang: Lang
  say: Say
  gone: () => void
}) => (
  <>
    {mcp_on ? (
      <div data-still="mcp address">
        <CopyField label={say('mcp_address')} text={`${address ?? location.origin}/mcp`} say={say} />
      </div>
    ) : null}
    {apps.length === 0 ? null : (
      <ul class="rows">
        {apps.map((app) => (
          <Row key={app.id} app={app} lang={lang} say={say} gone={gone} />
        ))}
      </ul>
    )}
    <div class="buttons" data-still="apps buttons">
      {keys_on ? (
        <a class="button plain" href="/account/apps/new">
          <Icon name="plus" />
          {say('new_key')}
        </a>
      ) : null}
      <a href={`${source_url}/blob/main/docs/API.md`}>{say('api_reference')}</a>
    </div>
  </>
)

export const ConnectedApps = ({ lang, say }: { lang: Lang; say: Say }) => {
  const title = useRef<HTMLHeadingElement>(null)
  const { answer, load } = useAnswer(() =>
    Promise.all([call('list_connected_apps', {}), call('get_app_options', {}), call('get_version', {})]),
  )

  return (
    <section class="card" data-still="apps card">
      <header>
        <div>
          <h2 tabIndex={-1} ref={title}>
            {say('assistants_and_apps')}
          </h2>
          <p class="soft">{say('assistants_and_apps_text')}</p>
        </div>
      </header>
      {answer.state === 'failed' ? <Problem>{say('load_failed')}</Problem> : null}
      {answer.state === 'ready' ? (
        <Connected
          answer={answer.value}
          lang={lang}
          say={say}
          gone={() => {
            title.current?.focus()
            void load()
          }}
        />
      ) : null}
    </section>
  )
}
