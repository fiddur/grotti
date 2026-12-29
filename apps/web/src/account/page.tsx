import type { LangChoice, Me, Say, SignInState } from '@grotti/shared'

import { nameOfLang } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Button, Choice, Form, Problem, TextField } from '../form.tsx'
import { knownLang, langOptions } from '../language.ts'
import { Card, Page } from '../page.tsx'
import { useSignOut } from '../sign-out.tsx'
import { useDoing } from '../use.ts'
import { ByggvirCard } from './byggvir.tsx'
import { ConnectedApps } from './connected-apps.tsx'
import { IcaCard } from './ica.tsx'
import { PhoneCard } from './phone.tsx'
import { Picture } from './picture.tsx'
import { Ways } from './ways.tsx'

const notChosen = ({ default_lang }: SignInState, say: Say): string => {
  const lang = knownLang(default_lang)

  return lang === undefined
    ? say('language_of_device')
    : say('language_of_server', { language: nameOfLang(lang) })
}

const ownLang = ({ lang, lang_from }: Me): LangChoice =>
  lang_from === 'server' || lang_from === 'device' ? 'auto' : (knownLang(lang) ?? 'auto')

const You = ({ here }: { here: Here }) => {
  const { say, me, state, refresh } = here
  const [name, setName] = useState(me.name)
  const isSame = name.trim() === me.name
  const doing = useDoing(say)
  const update = (change: { name?: string; lang?: LangChoice }) =>
    void doing.run(async () => {
      await call('update_me', change)
      await refresh()
    })

  return (
    <Card title={say('you')}>
      <Picture here={here} />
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
        hint={say('language_text')}
        value={ownLang(me)}
        options={[{ value: 'auto', label: notChosen(state, say) }, ...langOptions]}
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
