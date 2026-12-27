import type { AppOptions, Reach, Say } from '@grotti/shared'

import { useCallback, useState } from 'preact/hooks'

import { CopyField } from '../account/copy-field.tsx'
import { inputOf, ReachForm } from '../account/reach-form.tsx'
import { call } from '../api.ts'
import { focusNow } from '../focus-now.ts'
import { Page } from '../page.tsx'
import { useAnswer } from '../use-answer.ts'

const TO_BEGIN_WITH: Reach = {
  rights: ['lists:read'],
  every_list: false,
  list_ids: [],
  every_household: false,
  household_ids: [],
}

const KeyMade = ({ name, value, say }: { name: string; value: string; say: Say }) => (
  <Page title={say('key_made')}>
    <section class="card">
      <h2 tabIndex={-1} ref={focusNow}>
        {name}
      </h2>
      <p>{say('key_made_text')}</p>
      <CopyField label={say('api_key')} value={value} say={say} />
      <p class="soft">{say('key_use')}</p>
      <div class="buttons">
        <a class="button" href="/account">
          {say('done')}
        </a>
      </div>
    </section>
  </Page>
)

const KeyForm = ({ options, say }: { options: AppOptions; say: Say }) => {
  const [name, setName] = useState('')
  const [reach, setReach] = useState(TO_BEGIN_WITH)
  const [state, setState] = useState<'open' | 'waiting' | 'failed' | { key: string }>('open')
  const make = (event: Event) => {
    event.preventDefault()
    setState('waiting')
    call('create_api_key', { name: name.trim(), ...inputOf(reach) }).then(
      ({ key }) => setState({ key }),
      () => setState('failed'),
    )
  }
  if (typeof state === 'object') return <KeyMade name={name.trim()} value={state.key} say={say} />

  return (
    <Page title={say('new_key')}>
      <p class="lead">{say('new_key_text')}</p>
      <form class="card" onSubmit={make}>
        <div class="field">
          <label for="key-name">{say('key_name')}</label>
          <input
            id="key-name"
            value={name}
            required
            pattern=".*\S.*"
            maxLength={100}
            autocomplete="off"
            aria-describedby="key-name-text"
            onInput={({ currentTarget }) => setName(currentTarget.value)}
          />
          <small id="key-name-text">{say('key_name_text')}</small>
        </div>
        <ReachForm
          asks={options.rights}
          title={say('it_may')}
          say={say}
          options={options}
          reach={reach}
          change={(changed) => setReach({ ...reach, ...changed })}
        />
        {state === 'failed' ? <p role="alert">{say('could_not_save')}</p> : null}
        <div class="buttons">
          <button type="submit" class="main" disabled={state === 'waiting' || reach.rights.length === 0}>
            {say('make_key')}
          </button>
          <a class="button" href="/account">
            {say('cancel')}
          </a>
        </div>
      </form>
    </Page>
  )
}

export const NewKeyPage = ({ say }: { say: Say }) => {
  const ask = useCallback(() => call('get_app_options', {}), [])
  const answer = useAnswer(ask)
  if (answer.state === 'waiting') return null
  if (answer.state === 'ready' && answer.value.keys_on) return <KeyForm options={answer.value} say={say} />

  return (
    <Page title={say('new_key')}>
      <p role="alert">{say(answer.state === 'failed' ? 'could_not_load' : 'keys_switched_off')}</p>
    </Page>
  )
}
