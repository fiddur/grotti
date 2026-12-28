import type { AppOptions, ConnectedApp, Reach, Say } from '@grotti/shared'

import { everyRightIn } from '@grotti/shared'
import { useLocation, useRoute } from 'preact-iso'
import { useState } from 'preact/hooks'

import { changesIn, ReachForm } from '../account/reach-form.tsx'
import { call, codeOf } from '../api.ts'
import { Button, Problem } from '../form.tsx'
import { Page } from '../page.tsx'
import { useAnswer } from '../use.ts'

const idsOf = (picked: readonly { id: string }[]) => picked.map(({ id }) => id)

const Change = ({
  app,
  options,
  say,
  is_outdated,
  outdated,
}: {
  app: ConnectedApp
  options: AppOptions
  say: Say
  is_outdated: boolean
  outdated: () => void
}) => {
  const { route } = useLocation()
  const [state, setState] = useState<'open' | 'waiting' | 'failed'>('open')
  const before: Reach = {
    rights: app.rights,
    every_list: app.every_list,
    list_ids: idsOf(app.lists),
    every_household: app.every_household,
    household_ids: idsOf(app.households),
  }
  const [reach, setReach] = useState(before)
  const save = (event: Event) => {
    event.preventDefault()
    setState('waiting')
    call('update_connected_app', { app_id: app.id, ...changesIn(before, reach) }).then(
      () => route('/account'),
      (failure) => {
        const code = codeOf(failure)
        if (code === 'not_allowed' || code === 'not_found') outdated()
        else setState('failed')
      },
    )
  }

  return (
    <Page title={app.name}>
      <form class="card" onSubmit={save}>
        {is_outdated ? <Problem>{say('choices_changed')}</Problem> : null}
        <ReachForm
          asks={everyRightIn([...options.rights, ...app.rights])}
          title={say('it_may')}
          say={say}
          options={options}
          reach={reach}
          change={(changed) => setReach({ ...reach, ...changed })}
        />
        {state === 'failed' ? <Problem>{say('could_not_save')}</Problem> : null}
        <div class="buttons">
          <Button look="main" type="submit" busy={state === 'waiting'}>
            {say('save')}
          </Button>
          <a class="button plain" href="/account">
            {say('cancel')}
          </a>
        </div>
      </form>
    </Page>
  )
}

export const ChangeAppPage = ({ say }: { say: Say }) => {
  const { id } = useRoute().params
  const [round, setRound] = useState(0)
  const { answer, load } = useAnswer(() =>
    Promise.all([call('list_connected_apps', {}), call('get_app_options', {})]),
  )
  if (answer.state === 'waiting') return null
  if (answer.state === 'failed') {
    return (
      <Page title={say('assistants_and_apps')}>
        <Problem>{say('load_failed')}</Problem>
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

  return (
    <Change
      key={round}
      app={app}
      options={options}
      say={say}
      is_outdated={round > 0}
      outdated={() => void load().then(() => setRound(round + 1))}
    />
  )
}
