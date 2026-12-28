import type { TextKey } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'
import type { PickedWhoSees } from './who-sees.ts'

import { call } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Form, TextField } from '../form.tsx'
import { useDoing } from '../use.ts'
import { whoSees } from './who-sees.ts'

const ONLY_ME = 'only_me'

const starters: readonly TextKey[] = ['weekly_shopping', 'building_supplies', 'pharmacy']

export const NewList = ({
  here,
  hasStarters = false,
  onMade,
}: {
  here: Here
  hasStarters?: boolean
  onMade: (list_id: string) => void
}) => {
  const { say, household, households, live, contact } = here
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<PickedWhoSees | null>(null)
  const household_id = whoSees(picked, household?.id, households)
  const doing = useDoing(say)
  const isOff = contact !== 'good'
  const make = (wanted: string) => {
    if (isOff || doing.busy) return
    void doing.run(async () => {
      const { list } = await call('create_list', { name: wanted, household_id })
      await live.catchUp()
      onMade(list.id)
    })
  }

  return (
    <Form doing={doing} onSubmit={() => make(name)}>
      <TextField
        label={say('list_name')}
        value={name}
        onValue={setName}
        required
        placeholder={say('weekly_shopping')}
        autocomplete="off"
      />
      {households.length === 0 ? null : (
        <Choice
          label={say('who_sees_it')}
          value={household_id ?? ONLY_ME}
          options={[
            ...households.map((one) => ({ value: one.id, label: say('everyone_in', { name: one.name }) })),
            { value: ONLY_ME, label: say('only_me') },
          ]}
          onValue={(value) =>
            setPicked({ household_id: value === ONLY_ME ? null : value, shown: household?.id })
          }
        />
      )}
      <div class="buttons">
        <Button look="main" type="submit" busy={doing.busy} off={isOff}>
          {say('make_list')}
        </Button>
      </div>
      {isOff ? <p class="hint">{say('needs_connection')}</p> : null}
      {hasStarters ? (
        <div class="buttons">
          <span class="soft">{say('start_with')}</span>
          {starters.map((starter) => (
            <Button key={starter} icon="plus" off={isOff || doing.busy} onClick={() => make(say(starter))}>
              {say(starter)}
            </Button>
          ))}
        </div>
      ) : null}
    </Form>
  )
}

export const NewListDialog = ({
  here,
  onClose,
  onMade,
}: {
  here: Here
  onClose: () => void
  onMade: (list_id: string) => void
}) => (
  <Dialog title={here.say('new_list')} say={here.say} onClose={onClose}>
    <NewList here={here} onMade={onMade} />
  </Dialog>
)
