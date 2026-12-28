import type { ServerSettings } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { Button, Form, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { LegalLinks } from '../pages/legal.tsx'
import { useDoing } from '../use.ts'

const writtenIn = ({ name, run_by = '', contact_email = '' }: ServerSettings) => ({
  name,
  run_by,
  contact_email,
})

export const ThisServer = ({ here: { say }, settings, update }: Setting) => {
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
      <p class="links">
        <LegalLinks say={say} />
      </p>
    </Card>
  )
}
