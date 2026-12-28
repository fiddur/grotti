import type { Lang } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Button, Choice, Form, Problem, TextField } from '../form.tsx'
import { Card, Page } from '../page.tsx'
import { useSignOut } from '../sign-out.tsx'
import { useDoing } from '../use.ts'
import { ByggvirCard } from './byggvir.tsx'
import { ConnectedApps } from './connected-apps.tsx'
import { IcaCard } from './ica.tsx'
import { PhoneCard } from './phone.tsx'
import { Ways } from './ways.tsx'

const languages: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'sv', label: 'Svenska' },
]

const You = ({ here: { say, me, refresh } }: { here: Here }) => {
  const [name, setName] = useState(me.name)
  const isSame = name.trim() === me.name
  const doing = useDoing(say)
  const update = (change: { name?: string; lang?: Lang }) =>
    void doing.run(async () => {
      await call('update_me', change)
      await refresh()
    })

  return (
    <Card title={say('you')}>
      <Form doing={doing} onSubmit={() => isSame || update({ name })}>
        <TextField
          label={say('name')}
          hint={say('name_text')}
          value={name}
          onValue={setName}
          required
          autocomplete="name"
        />
        {isSame ? null : (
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
  const { say, me, state, live } = here
  const doing = useDoing(say)
  const { signOut, question } = useSignOut({ live, say, onOut: () => location.assign('/sign-in') })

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
      {question}
      <div class="columns">
        <div>
          {state.offers_android_app ? <PhoneCard here={here} /> : null}
          <You here={here} />
          <ByggvirCard lang={here.lang} say={say} />
          <IcaCard here={here} />
        </div>
        <div>
          <Ways here={here} />
          <ConnectedApps lang={here.lang} say={say} />
        </div>
      </div>
    </Page>
  )
}
