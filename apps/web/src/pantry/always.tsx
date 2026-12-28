import { useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { newId } from '../copy/new-id.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Form, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useInOrder } from '../keys.ts'
import { Card } from '../page.tsx'
import { thingNamed } from './amounts.ts'

const AddAlways = ({
  here: { say, live },
  pantry: { household_id, things },
  onClose,
}: {
  here: Here
  pantry: ShownPantry
  onClose: () => void
}) => {
  const [name, setName] = useState('')
  const save = () => {
    const known = thingNamed(things, name)
    void live.make(
      known === undefined
        ? {
            operation: 'add_things',
            input: { household_id, things: [{ id: newId(), name: name.trim(), always_at_home: true }] },
          }
        : { operation: 'update_thing', input: { thing_id: known.id, always_at_home: true } },
    )
    onClose()
  }

  return (
    <Dialog title={say('always_at_home')} say={say} onClose={onClose}>
      <Form doing={{ problem: undefined }} onSubmit={save}>
        <TextField
          label={say('always_add')}
          value={name}
          onValue={setName}
          required
          pattern=".*\S.*"
          autocomplete="off"
          options={things.filter((thing) => !thing.always_at_home).map((thing) => thing.name)}
        />
        <div class="buttons">
          <Button look="main" type="submit">
            {say('add')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}

export const AlwaysAtHome = ({
  here,
  pantry,
  canChange,
}: {
  here: Here
  pantry: ShownPantry
  canChange: boolean
}) => {
  const { say, live } = here
  const [isAdding, setAdding] = useState(false)
  const always = useInOrder(pantry.things.filter(({ always_at_home }) => always_at_home))

  return (
    <Card
      title={say('always_at_home')}
      text={say('always_at_home_all_text')}
      action={
        canChange ? (
          <Button icon="plus" onClick={() => setAdding(true)}>
            {say('add')}
          </Button>
        ) : undefined
      }
    >
      {always.length === 0 ? (
        <p class="soft">{say('always_none')}</p>
      ) : (
        <ul class="starters">
          {always.map(({ id, name }) => (
            <li key={id} class="starter there" data-still={`always ${id}`}>
              <a href={`/pantry/things/${id}`}>{name}</a>
              {canChange ? (
                <button
                  type="button"
                  class="round"
                  aria-label={say('always_remove', { name })}
                  onClick={() =>
                    void live.make({
                      operation: 'update_thing',
                      input: { thing_id: id, always_at_home: false },
                    })
                  }
                >
                  <Icon name="cross" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {isAdding ? <AddAlways here={here} pantry={pantry} onClose={() => setAdding(false)} /> : null}
    </Card>
  )
}
