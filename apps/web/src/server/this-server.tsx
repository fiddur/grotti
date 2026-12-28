import type { ServerSettings } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { Button, Choice, Form, Problem, TextField } from '../form.tsx'
import { knownLang, langOptions } from '../language.ts'
import { Card } from '../page.tsx'
import { LegalLinks } from '../pages/legal.tsx'
import { useDoing } from '../use.ts'

const writtenIn = ({ name, run_by = '', contact_email = '' }: ServerSettings) => ({
  name,
  run_by,
  contact_email,
})

const DefaultLanguage = ({ here: { say }, settings: { default_lang }, update }: Setting) => {
  const doing = useDoing(say)

  return (
    <>
      <Choice
        label={say('default_language')}
        hint={say('default_language_text')}
        value={knownLang(default_lang) ?? 'auto'}
        options={[{ value: 'auto', label: say('language_of_device') }, ...langOptions]}
        busy={doing.busy}
        onValue={(lang) => void doing.run(() => update({ default_lang: lang }))}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </>
  )
}

export const ThisServer = (setting: Setting) => {
  const {
    here: { say },
    settings,
    update,
  } = setting
  const [before, setBefore] = useState(() => writtenIn(settings))
  const [now, setNow] = useState(before)
  const write = (change: Partial<typeof now>) => setNow((held) => ({ ...held, ...change }))
  const { name, run_by, contact_email } = now
  const changed = {
    ...(name.trim() === before.name ? {} : { name }),
    ...(run_by.trim() === before.run_by ? {} : { run_by }),
    ...(contact_email.trim() === before.contact_email ? {} : { contact_email }),
  }
  const isSame = Object.keys(changed).length === 0
  const doing = useDoing(say)
  const save = async () => {
    const saved = writtenIn(await update(changed))
    setBefore(saved)
    setNow((held) => ({
      name: held.name === now.name ? saved.name : held.name,
      run_by: held.run_by === now.run_by ? saved.run_by : held.run_by,
      contact_email: held.contact_email === now.contact_email ? saved.contact_email : held.contact_email,
    }))
  }

  return (
    <Card title={say('this_server')}>
      <Form doing={doing} onSubmit={() => isSame || void doing.run(save)}>
        <TextField
          label={say('name')}
          value={name}
          onValue={(text) => write({ name: text })}
          required
          autocomplete="off"
        />
        <TextField
          label={say('run_by')}
          hint={say('run_by_text')}
          value={run_by}
          onValue={(text) => write({ run_by: text })}
          autocomplete="off"
        />
        <TextField
          label={say('contact_email')}
          hint={say('contact_email_text')}
          type="email"
          value={contact_email}
          onValue={(text) => write({ contact_email: text })}
          autocomplete="off"
        />
        {isSame ? null : (
          <div class="buttons">
            <Button type="submit" busy={doing.busy}>
              {say('save')}
            </Button>
          </div>
        )}
      </Form>
      <DefaultLanguage {...setting} />
      <p class="links">
        <LegalLinks say={say} />
      </p>
    </Card>
  )
}
