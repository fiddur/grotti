import type { Lang, Section } from '@grotti/shared'

import { sectionIn } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call, gone, insisting } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { MoveButtons, Sortable } from '../sortable.tsx'
import { useDoing } from '../use.ts'
import { indexAmong, isIn, without } from './order.ts'

type NewSection = { id?: string; name: string }

type Change = (sections: readonly Section[]) => NewSection[]

type Save = (change: Change) => Promise<void>

const added =
  (name: string): Change =>
  (sections) => [...sections, { name }]

const renamed =
  ({ id }: Section, name: string): Change =>
  (sections) =>
    sections.map((one) => (one.id === id ? { ...one, name } : one))

const removed =
  (section: Section): Change =>
  (sections) =>
    without(sections, section)

const reordered =
  (order: Section[], moved: Section): Change =>
  (sections) => {
    const now = sections.find(({ id }) => id === moved.id)
    if (now === undefined) throw gone()

    return without(sections, moved).toSpliced(indexAmong(sections, order, moved), 0, now)
  }

const SectionForm = ({
  here: { say, lang },
  household,
  section,
  save,
  onClose,
}: InHousehold & { section: Section | undefined; save: Save; onClose: () => void }) => {
  const [name, setName] = useState(section?.name ?? '')
  const doing = useDoing(say)
  const isSame = name.trim() === section?.name
  const finish = (change: Change) =>
    void doing.run(async () => {
      await save((now) => {
        if (section !== undefined && !isIn(now, section)) throw gone()

        return change(now)
      })
      onClose()
    })

  return (
    <Dialog title={section?.name ?? say('add_section')} say={say} onClose={onClose}>
      <Form
        doing={doing}
        onSubmit={() => {
          if (isSame) onClose()
          else finish(section === undefined ? added(name) : renamed(section, name))
        }}
      >
        <TextField label={say('section_name')} value={name} onValue={setName} required autocomplete="off" />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy}>
            {say(section === undefined ? 'add' : 'save')}
          </Button>
          {section === undefined ? null : (
            <Button look="quiet" busy={doing.busy} onClick={() => finish(removed(section))}>
              {say('remove_section')}
            </Button>
          )}
        </div>
        {section === undefined ? null : <p class="hint">{say('remove_section_text')}</p>}
      </Form>
      {section === undefined ? null : (
        <MoveButtons
          items={inLanguage(household.sections, lang)}
          item={section}
          busy={doing.busy}
          say={say}
          onOrder={(order, moved) => doing.run(() => save(reordered(order, moved)))}
        />
      )}
    </Dialog>
  )
}

const inLanguage = (sections: readonly Section[], lang: Lang): Section[] =>
  sections.map((one) => ({ ...one, name: sectionIn(lang, one.name) }))

export const StoreOrder = (all: InHousehold) => {
  const { here, household, put } = all
  const { say, lang } = here
  const { id: household_id, role } = household
  const sections = inLanguage(household.sections, lang)
  const [chosen, setChosen] = useState<Section | 'new'>()
  const doing = useDoing(say)
  const canChange = role === 'runs'
  const tryToSave = async (change: Change) => {
    const now = await call('get_household', { household_id })
    put(now)
    put(await call('set_store_order', { household_id, sections: change(now.sections), before: now.sections }))
  }
  const save: Save = (change) => insisting(() => tryToSave(change))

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
        onOrder={canChange ? (order, moved) => doing.run(() => save(reordered(order, moved))) : undefined}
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
          save={save}
          onClose={() => setChosen(undefined)}
        />
      )}
    </Card>
  )
}
