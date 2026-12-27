import type { AppOptions, Reach, Say } from '@grotti/shared'

import { useState } from 'preact/hooks'

import { inputOf, ReachForm } from '../account/reach-form.tsx'
import { call } from '../api.ts'
import { CopyField } from '../copy.tsx'
import { focusNow } from '../focus-now.ts'
import { Button, Problem, TextField } from '../form.tsx'
import { Page } from '../page.tsx'
import { useAnswer } from '../use.ts'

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
      <CopyField label={say('api_key')} text={value} say={say} />
      <p class="soft">{say('key_use')}</p>
      <div class="buttons">
        <a class="button plain" href="/account">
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
        <TextField
          label={say('key_name')}
          hint={say('key_name_text')}
          value={name}
          onValue={setName}
          required
          pattern=".*\S.*"
          maxLength={100}
          autocomplete="off"
        />
        <ReachForm
          asks={options.rights}
          title={say('it_may')}
          say={say}
          options={options}
          reach={reach}
          change={(changed) => setReach({ ...reach, ...changed })}
        />
        {state === 'failed' ? <Problem>{say('could_not_save')}</Problem> : null}
        <div class="buttons">
          <Button look="main" type="submit" busy={state === 'waiting'} off={reach.rights.length === 0}>
            {say('make_key')}
          </Button>
          <a class="button plain" href="/account">
            {say('cancel')}
          </a>
        </div>
      </form>
    </Page>
  )
}

export const NewKeyPage = ({ say }: { say: Say }) => {
  const { answer } = useAnswer(() => call('get_app_options', {}))
  if (answer.state === 'waiting') return null
  if (answer.state === 'ready' && answer.value.keys_on) return <KeyForm options={answer.value} say={say} />

  return (
    <Page title={say('new_key')}>
      <Problem>{say(answer.state === 'failed' ? 'load_failed' : 'keys_switched_off')}</Problem>
    </Page>
  )
}
