import type { Section } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { Sortable } from '../sortable.tsx'
import { useDoing } from '../use.ts'

type NewSection = { id?: string; name: string }

const SectionForm = ({
  here: { say },
  household: { sections },
  section,
  onSave,
  onClose,
}: InHousehold & {
  section: Section | undefined
  onSave: (sections: NewSection[]) => Promise<void>
  onClose: () => void
}) => {
  const [name, setName] = useState(section?.name ?? '')
  const doing = useDoing(say)
  const saving = (next: NewSection[]) =>
    void doing.run(async () => {
      await onSave(next)
      onClose()
    })
  const save = () =>
    saving(
      section === undefined
        ? [...sections, { name }]
        : sections.map((one) => (one.id === section.id ? { ...one, name } : one)),
    )

  return (
    <Dialog title={section?.name ?? say('add_section')} say={say} onClose={onClose}>
      <Form doing={doing} onSubmit={save}>
        <TextField label={say('section_name')} value={name} onValue={setName} required autocomplete="off" />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy}>
            {say(section === undefined ? 'add' : 'save')}
          </Button>
          {section === undefined ? null : (
            <Button
              look="quiet"
              busy={doing.busy}
              onClick={() => saving(sections.filter(({ id }) => id !== section.id))}
            >
              {say('remove_section')}
            </Button>
          )}
        </div>
        {section === undefined ? null : <p class="hint">{say('remove_section_text')}</p>}
      </Form>
    </Dialog>
  )
}

export const StoreOrder = (all: InHousehold) => {
  const { here, household, put } = all
  const { say } = here
  const { id: household_id, sections, role } = household
  const [chosen, setChosen] = useState<Section | 'new'>()
  const doing = useDoing(say)
  const canChange = role === 'runs'
  const save = async (next: NewSection[]) =>
    put(await call('set_store_order', { household_id, sections: next }))

  return (
    <Card
      title={say('store_order')}
      text={say('store_order_text')}
      action={
        canChange ? (
          <Button icon="plus" onClick={() => setChosen('new')}>
            {say('add_section')}
          </Button>
        ) : undefined
      }
    >
      <Sortable
        items={sections}
        say={say}
        onOrder={canChange ? (order) => void doing.run(() => save(order)) : undefined}
      >
        {(section) =>
          canChange ? (
            <button type="button" class="row" onClick={() => setChosen(section)}>
              {section.name}
            </button>
          ) : (
            <span class="row">{section.name}</span>
          )
        }
      </Sortable>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {chosen === undefined ? null : (
        <SectionForm
          {...all}
          section={chosen === 'new' ? undefined : chosen}
          onSave={save}
          onClose={() => setChosen(undefined)}
        />
      )}
    </Card>
  )
}
