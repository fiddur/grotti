import type { AppOptions, ConnectedApp, Reach, Say } from '@grotti/shared'

import { everyRightIn } from '@grotti/shared'
import { useLocation, useRoute } from 'preact-iso'
import { useCallback, useState } from 'preact/hooks'

import { inputOf, ReachForm } from '../account/reach-form.tsx'
import { call, statusOf } from '../api.ts'
import { Page } from '../page.tsx'
import { useAnswer } from '../use-answer.ts'

const idsOf = (picked: readonly { id: string }[]) => picked.map(({ id }) => id)

const Change = ({ app, options, say }: { app: ConnectedApp; options: AppOptions; say: Say }) => {
  const { route } = useLocation()
  const [state, setState] = useState<'open' | 'waiting' | 'failed' | 'gone'>('open')
  const [reach, setReach] = useState<Reach>({
    rights: app.rights,
    every_list: app.every_list,
    list_ids: idsOf(app.lists),
    every_household: app.every_household,
    household_ids: idsOf(app.households),
  })
  const save = (event: Event) => {
    event.preventDefault()
    setState('waiting')
    call('update_connected_app', { app_id: app.id, ...inputOf(reach) }).then(
      () => route('/account'),
      (failure) => setState(statusOf(failure) === 404 ? 'gone' : 'failed'),
    )
  }

  return (
    <Page title={app.name}>
      <form class="card" onSubmit={save}>
        <ReachForm
          asks={everyRightIn([...options.rights, ...app.rights])}
          title={say('it_may')}
          say={say}
          options={options}
          reach={reach}
          change={(changed) => setReach({ ...reach, ...changed })}
        />
        {state === 'failed' ? <p role="alert">{say('could_not_save')}</p> : null}
        {state === 'gone' ? <p role="alert">{say('app_gone')}</p> : null}
        <div class="buttons">
          <button type="submit" class="main" disabled={state === 'waiting'}>
            {say('save')}
          </button>
          <a class="button" href="/account">
            {say('cancel')}
          </a>
        </div>
      </form>
    </Page>
  )
}

export const ChangeAppPage = ({ say }: { say: Say }) => {
  const { id } = useRoute().params
  const ask = useCallback(
    () => Promise.all([call('list_connected_apps', {}), call('get_app_options', {})]),
    [id],
  )
  const answer = useAnswer(ask)
  if (answer.state === 'waiting') return null
  if (answer.state === 'failed') {
    return (
      <Page title={say('assistants_and_apps')}>
        <p role="alert">{say('could_not_load')}</p>
      </Page>
    )
  }

  const [{ apps }, options] = answer.value
  const app = apps.find((one) => one.id === id && one.kind !== 'phone')
  if (app === undefined) {
    return (
      <Page title={say('app_gone')}>
        <p>{say('app_gone_text')}</p>
        <a href="/account">{say('to_account')}</a>
      </Page>
    )
  }

  return <Change app={app} options={options} say={say} />
}
