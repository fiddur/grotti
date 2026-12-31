import type { Household, TextKey } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call, gone, insisting } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { LabelName } from '../lists/label-name.tsx'
import { Card } from '../page.tsx'
import { MoveButtons, Sortable } from '../sortable.tsx'
import { useDoing } from '../use.ts'
import { EmojiChoice } from './emoji.tsx'
import { indexAmong, isIn, without } from './order.ts'

interface Named {
  id: string
  name: string
  emoji?: string | null
}

type Written = Omit<Named, 'id'>

export type NewNamed = Written & { id?: string }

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
  has_emoji: boolean
  read: (household: Household) => Named[]
  write: (household_id: string, now: { wanted: NewNamed[]; before: Named[] }) => Promise<Household>
}

const added =
  (written: Written): Change =>
  (all) => [...all, written]

const changed =
  ({ id }: Named, written: Partial<Written>): Change =>
  (all) =>
    all.map((one) => (one.id === id ? { ...one, ...written } : one))

const whatChanged = (named: Named | undefined, written: Written): Change | undefined => {
  if (named === undefined) return added(written)
  const isSameName = written.name.trim() === named.name
  const { emoji = null } = written
  const isSameEmoji = emoji === (named.emoji ?? null)
  if (isSameName && isSameEmoji) return undefined

  return changed(named, { ...(isSameName ? {} : { name: written.name }), ...(isSameEmoji ? {} : { emoji }) })
}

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
  kind: { texts, longest, has_emoji },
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
  const [emoji, setEmoji] = useState(named?.emoji ?? null)
  const doing = useDoing(say)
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
          const change = whatChanged(named, has_emoji ? { name, emoji } : { name })
          if (change === undefined) onClose()
          else finish(change)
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
        {has_emoji ? <EmojiChoice say={say} emoji={emoji} onChosen={setEmoji} /> : null}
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
              <LabelName label={{ emoji: null, ...named }} />
            </button>
          ) : (
            <span class="row">
              <LabelName label={{ emoji: null, ...named }} />
            </span>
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
