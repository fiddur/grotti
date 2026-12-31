import type { Household, TextKey } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call, gone, insisting } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { MoveButtons, Sortable } from '../sortable.tsx'
import { useDoing } from '../use.ts'
import { indexAmong, isIn, without } from './order.ts'

interface Named {
  id: string
  name: string
}

export type NewNamed = { id?: string; name: string }

type Change = (all: readonly Named[]) => NewNamed[]

type Save = (change: Change) => Promise<void>

interface Texts {
  title: TextKey
  text: TextKey
  add: TextKey
  name: TextKey
  remove: TextKey
  remove_text: TextKey
}

interface Kind {
  texts: Texts
  longest: number
  read: (household: Household) => Named[]
  write: (household_id: string, now: { wanted: NewNamed[]; before: Named[] }) => Promise<Household>
}

const added =
  (name: string): Change =>
  (all) => [...all, { name }]

const renamed =
  ({ id }: Named, name: string): Change =>
  (all) =>
    all.map((one) => (one.id === id ? { ...one, name } : one))

const removed =
  (named: Named): Change =>
  (all) =>
    without(all, named)

const reordered =
  (order: Named[], moved: Named): Change =>
  (all) => {
    const now = all.find(({ id }) => id === moved.id)
    if (now === undefined) throw gone()

    return without(all, moved).toSpliced(indexAmong(all, order, moved), 0, now)
  }

const NamedForm = ({
  here: { say },
  kind: { texts, longest },
  all,
  named,
  save,
  onClose,
}: Pick<InHousehold, 'here'> & {
  kind: Kind
  all: readonly Named[]
  named: Named | undefined
  save: Save
  onClose: () => void
}) => {
  const [name, setName] = useState(named?.name ?? '')
  const doing = useDoing(say)
  const isSame = name.trim() === named?.name
  const finish = (change: Change) =>
    void doing.run(async () => {
      await save((now) => {
        if (named !== undefined && !isIn(now, named)) throw gone()

        return change(now)
      })
      onClose()
    })

  return (
    <Dialog title={named?.name ?? say(texts.add)} say={say} onClose={onClose}>
      <Form
        doing={doing}
        onSubmit={() => {
          if (isSame) onClose()
          else finish(named === undefined ? added(name) : renamed(named, name))
        }}
      >
        <TextField
          label={say(texts.name)}
          value={name}
          onValue={setName}
          maxLength={longest}
          required
          autocomplete="off"
        />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy}>
            {say(named === undefined ? 'add' : 'save')}
          </Button>
          {named === undefined ? null : (
            <Button look="quiet" busy={doing.busy} onClick={() => finish(removed(named))}>
              {say(texts.remove)}
            </Button>
          )}
        </div>
        {named === undefined ? null : <p class="hint">{say(texts.remove_text)}</p>}
      </Form>
      {named === undefined ? null : (
        <MoveButtons
          items={all}
          item={named}
          busy={doing.busy}
          say={say}
          onOrder={(order, moved) => doing.run(() => save(reordered(order, moved)))}
        />
      )}
    </Dialog>
  )
}

export const NamedInOrder = ({
  here,
  household,
  put,
  kind,
  all,
}: InHousehold & { kind: Kind; all: readonly Named[] }) => {
  const { say } = here
  const { id: household_id, role } = household
  const { texts, read, write } = kind
  const [chosen, setChosen] = useState<Named | 'new'>()
  const doing = useDoing(say)
  const canChange = role === 'runs'
  const tryToSave = async (change: Change) => {
    const now = await call('get_household', { household_id })
    put(now)
    const before = read(now)
    put(await write(household_id, { wanted: change(before), before }))
  }
  const save: Save = (change) => insisting(() => tryToSave(change))

  return (
    <Card
      title={say(texts.title)}
      text={say(texts.text)}
      action={
        canChange ? (
          <Button icon="plus" onClick={() => setChosen('new')}>
            {say(texts.add)}
          </Button>
        ) : undefined
      }
    >
      <Sortable
        items={all}
        say={say}
        onOrder={canChange ? (order, moved) => doing.run(() => save(reordered(order, moved))) : undefined}
      >
        {(named) =>
          canChange ? (
            <button type="button" class="row" onClick={() => setChosen(named)}>
              {named.name}
            </button>
          ) : (
            <span class="row">{named.name}</span>
          )
        }
      </Sortable>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {chosen === undefined ? null : (
        <NamedForm
          here={here}
          kind={kind}
          all={all}
          named={chosen === 'new' ? undefined : chosen}
          save={save}
          onClose={() => setChosen(undefined)}
        />
      )}
    </Card>
  )
}
