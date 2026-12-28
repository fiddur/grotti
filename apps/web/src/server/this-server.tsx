import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { Button, Form, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

export const ThisServer = ({ here: { say }, settings, update }: Setting) => {
  const [name, setName] = useState(settings.name)
  const isSame = name.trim() === settings.name
  const doing = useDoing(say)
  const save = async () => setName((await update({ name })).name)

  return (
    <Card title={say('this_server')}>
      <Form doing={doing} onSubmit={() => isSame || void doing.run(save)}>
        <TextField label={say('name')} value={name} onValue={setName} required autocomplete="off" />
        {isSame ? null : (
          <div class="buttons">
            <Button type="submit" busy={doing.busy}>
              {say('save')}
            </Button>
          </div>
        )}
      </Form>
    </Card>
  )
}
