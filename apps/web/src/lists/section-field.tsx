import type { Item, Section } from '@grotti/shared'

import { sectionsOn } from '@grotti/shared'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { pickSection } from '../copy/shown.ts'
import { Button, Choice, TextField } from '../form.tsx'

const NONE = ''
const NEW = '+'

const NewSection = ({ here: { say }, onName }: { here: Here; onName: (name: string) => void }) => {
  const [name, setName] = useState('')
  const form = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => form.current?.querySelector('input')?.focus(), [])

  return (
    <form
      class="new-section"
      ref={form}
      onSubmit={(event) => {
        event.preventDefault()
        if (name.trim() !== '') onName(name.trim())
      }}
    >
      <TextField label={say('section_name')} value={name} onValue={setName} autocomplete="off" />
      <Button look="main" type="submit">
        {say('add')}
      </Button>
    </form>
  )
}

export const SectionField = ({
  here,
  shown,
  item,
  isShopping,
}: {
  here: Here
  shown: ShownList
  item: Item
  isShopping: boolean
}) => {
  const { say, live, households } = here
  const { sections, list } = shown
  const [isNaming, setNaming] = useState(false)
  const field = useRef<HTMLDivElement>(null)
  const mayMake = households.some(({ id, role }) => id === list.household_id && role === 'runs')

  const current = sections.find(({ id }) => id === item.section_id)
  const wasWithout = useRef(false)
  if (isShopping && sections.length > 0 && current === undefined) wasWithout.current = true
  const picked = (section: Section | undefined) =>
    section === undefined ? { section_id: NONE } : pickSection(sections, section)

  const put = (chosen: Section | undefined) => {
    setNaming(false)
    const section = picked(chosen)
    if (JSON.stringify(section) === JSON.stringify(picked(current))) return
    void live.make({
      operation: 'update_item',
      input: { list_id: item.list_id, item_id: item.id, ...section },
    })
  }

  return (
    <div class="section-field" ref={field}>
      <Choice
        label={say('section')}
        value={isNaming ? NEW : (current?.id ?? NONE)}
        options={[
          {
            value: NONE,
            label: say(wasWithout.current && current === undefined ? 'set_section' : 'no_section'),
          },
          ...sectionsOn(list, sections, here.lang).map(({ id, name }) => ({ value: id, label: name })),
          ...(mayMake ? [{ value: NEW, label: say('new_section') }] : []),
        ]}
        onValue={(id) => {
          if (id === NEW) setNaming(true)
          else put(sections.find((one) => one.id === id))
        }}
      />
      {isNaming ? (
        <NewSection
          here={here}
          onName={(name) => {
            field.current?.querySelector('select')?.focus()
            put({ id: NEW, name })
          }}
        />
      ) : null}
      {wasWithout.current ? (
        <p class={`soft${current === undefined ? '' : ' only-room'}`}>{say('set_section_text')}</p>
      ) : null}
    </div>
  )
}
