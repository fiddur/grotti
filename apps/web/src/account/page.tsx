import type { Lang } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { ask, call } from '../api.ts'
import { unsentIn } from '../copy/copy.ts'
import { Confirm } from '../dialog.tsx'
import { Button, Choice, Form, Problem, TextField } from '../form.tsx'
import { Card, Page } from '../page.tsx'
import { useDoing } from '../use.ts'
import { ConnectedApps } from './connected-apps.tsx'
import { PhoneCard } from './phone.tsx'
import { Ways } from './ways.tsx'

const languages: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'sv', label: 'Svenska' },
]

const You = ({ here: { say, me, refresh } }: { here: Here }) => {
  const [name, setName] = useState(me.name)
  const doing = useDoing(say)
  const update = (change: { name?: string; lang?: Lang }) =>
    void doing.run(async () => {
      await call('update_me', change)
      await refresh()
    })

  return (
    <Card title={say('you')}>
      <Form doing={doing} onSubmit={() => update({ name })}>
        <TextField
          label={say('name')}
          hint={say('name_text')}
          value={name}
          onValue={setName}
          required
          autocomplete="name"
        />
        {name.trim() === me.name ? null : (
          <div class="buttons">
            <Button type="submit" busy={doing.busy}>
              {say('save')}
            </Button>
          </div>
        )}
      </Form>
      <Choice
        label={say('language')}
        value={me.lang}
        options={languages}
        busy={doing.busy}
        onValue={(lang) => update({ lang })}
      />
    </Card>
  )
}

export const AccountPage = ({ here }: { here: Here }) => {
  const { say, me, state, copy, live } = here
  const doing = useDoing(say)
  const [isAsking, setAsking] = useState(false)
  const leave = async () => {
    await live.leave(() => ask('POST', '/api/auth/sign-out', {}))
    await live.clear()
    location.assign('/sign-in')
  }
  const signOut = async () => {
    if (unsentIn(copy).length > 0) {
      await live.catchUp()
      if (unsentIn(live.now().copy).length > 0) return setAsking(true)
    }

    return leave()
  }

  return (
    <Page
      title={me.name}
      text={say('account_text')}
      actions={
        <Button icon="leave" busy={doing.busy} onClick={() => void doing.run(signOut)}>
          {say('sign_out')}
        </Button>
      }
    >
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {isAsking ? (
        <Confirm
          title={say('sign_out_unsent')}
          text={say('sign_out_unsent_text')}
          action={say('sign_out')}
          say={say}
          onClose={() => setAsking(false)}
          act={leave}
        />
      ) : null}
      <div class="columns">
        <div>
          {state.offers_android_app ? <PhoneCard here={here} /> : null}
          <You here={here} />
        </div>
        <div>
          <Ways here={here} />
          <ConnectedApps lang={here.lang} say={say} />
        </div>
      </div>
    </Page>
  )
}
