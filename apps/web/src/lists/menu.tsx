import type { ListLang, ListSort } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { langs } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { IconName } from '../icons.tsx'

import { call } from '../api.ts'
import { clearable } from '../copy/shown.ts'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Choice, Form, TextField } from '../form.tsx'
import { howManyPeople } from '../household/counts.ts'
import { IcaDialog } from '../ica/dialog.tsx'
import { states } from '../ica/words.ts'
import { Icon } from '../icons.tsx'
import { langOptions } from '../names-in.ts'
import { pantryOf } from '../pantry/words.ts'
import { useDoing } from '../use.ts'
import { ShareDialog } from './share.tsx'

export type Asked = 'menu' | 'settings' | 'share' | 'ica' | 'clear' | 'delete' | 'leave'

interface InDialog {
  here: Here
  shown: ShownList
  onClose: () => void
}

const sorts = { store: 'sort_store', name: 'sort_name', added: 'sort_added' } as const

const Line = ({
  icon,
  title,
  text,
  off = false,
  onClick,
}: {
  icon: IconName
  title: string
  text: string
  off?: boolean
  onClick: () => void
}) => (
  <li>
    <button
      type="button"
      class="row"
      aria-disabled={off || undefined}
      onClick={() => {
        if (!off) onClick()
      }}
    >
      <Icon name={icon} />
      <span class="grow">
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
    </button>
  </li>
)

const seenBy = ({ say, households }: Here, { list }: ShownList): string => {
  const household = households.find(({ id }) => id === list.household_id)
  if (household !== undefined) {
    const guests = list.guests
      .filter(({ person }) => !household.people.some(({ id }) => id === person.id))
      .map(({ person }) => person.name)

    return [household.name, howManyPeople(household, say), ...guests].join(', ')
  }

  return list.people.length < 2 ? say('nobody_else') : list.people.map(({ name }) => name).join(', ')
}

const icaLine = ({ say }: Here, { list: { ica_name, ica_state } }: ShownList): string => {
  if (ica_name === null) return say('ica_line')
  const goes_with = say('ica_goes_with', { name: ica_name })

  return ica_state === undefined || ica_state === 'in_step'
    ? goes_with
    : `${goes_with}. ${say(states[ica_state])}`
}

const Menu = ({ here, shown, onClose, onAsk }: InDialog & { onAsk: (what: Asked) => void }) => {
  const { say, contact } = here
  const { list } = shown
  const { route } = useLocation()
  const isOff = contact !== 'good'
  const about = (text: string) => (isOff ? say('needs_connection') : text)
  const count = clearable(shown.items).length
  const ticked =
    count === 0
      ? say('clear_nothing')
      : count === 1
        ? say('clear_ticked_one')
        : say('clear_ticked_many', { count })

  return (
    <Dialog title={list.name} say={say} onClose={onClose}>
      <ul class="rows">
        <Line
          icon="lists"
          title={say('name_and_sorting')}
          text={about(say(sorts[list.sort]))}
          off={isOff}
          onClick={() => onAsk('settings')}
        />
        <Line
          icon="share"
          title={say('who_sees_it')}
          text={seenBy(here, shown)}
          onClick={() => onAsk('share')}
        />
        {here.state.offers_ica || list.ica_name !== null ? (
          <Line
            icon="sync"
            title="ICA"
            text={about(icaLine(here, shown))}
            off={isOff}
            onClick={() => onAsk('ica')}
          />
        ) : null}
        <Line
          icon="recipes"
          title={say('add_from_recipe')}
          text={about(say('add_from_recipe_text'))}
          off={isOff}
          onClick={() => route(`/recipes?list=${list.id}`)}
        />
        {pantryOf(here, list.household_id) === undefined ? null : (
          <Line
            icon="pantry"
            title={say('put_away')}
            text={count === 0 ? say('clear_nothing') : say('put_away_line')}
            off={count === 0}
            onClick={() => route(`/lists/${list.id}/put-away`)}
          />
        )}
        <Line
          icon="tick"
          title={say('clear_ticked')}
          text={ticked}
          off={count === 0}
          onClick={() => onAsk('clear')}
        />
        {list.can_manage ? (
          <Line
            icon="trash"
            title={say('delete_list')}
            text={about(say('delete_list_text'))}
            off={isOff}
            onClick={() => onAsk('delete')}
          />
        ) : null}
        {list.seen_as === 'guest' ? (
          <Line
            icon="leave"
            title={say('leave_list')}
            text={about(say('leave_list_text'))}
            off={isOff}
            onClick={() => onAsk('leave')}
          />
        ) : null}
      </ul>
    </Dialog>
  )
}

const Settings = ({ here, shown: { list }, onClose }: InDialog) => {
  const { say, live, contact, lang: spoken } = here
  const [before] = useState({ ...list, lang: list.lang ?? 'as_written' })
  const [name, setName] = useState(before.name)
  const [sort, setSort] = useState<ListSort>(before.sort)
  const [lang, setLang] = useState<ListLang>(before.lang)
  const doing = useDoing(say)
  const save = () =>
    void doing.run(async () => {
      await call('update_list', {
        list_id: list.id,
        ...(name === before.name ? {} : { name }),
        ...(sort === before.sort ? {} : { sort }),
        ...(lang === before.lang ? {} : { lang }),
      })
      await live.catchUp()
      onClose()
    })

  return (
    <Dialog title={say('name_and_sorting')} say={say} onClose={onClose}>
      <Form doing={doing} onSubmit={save}>
        <TextField label={say('list_name')} value={name} onValue={setName} required autocomplete="off" />
        <Choice
          label={say('sorting')}
          {...(sort === 'store' && list.household_id !== null ? { hint: say('sort_store_text') } : {})}
          value={sort}
          options={[
            { value: 'store', label: say('sort_store') },
            { value: 'name', label: say('sort_name') },
            { value: 'added', label: say('sort_added') },
          ]}
          onValue={setSort}
        />
        <Choice<ListLang>
          label={say('names_lang')}
          {...(lang === 'as_written' ? {} : { hint: say('names_lang_text') })}
          value={lang}
          options={[{ value: 'as_written', label: say('names_as_written') }, ...langOptions(langs, spoken)]}
          onValue={setLang}
        />
        <div class="buttons">
          <Button look="main" type="submit" busy={doing.busy} off={contact !== 'good'}>
            {say('save')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}

const Clear = ({ here: { say, live }, shown: { list, items }, onClose }: InDialog) => {
  const ticked = clearable(items)

  return (
    <Confirm
      title={say('clear_ticked')}
      text={
        ticked.length === 1 ? say('clear_ticked_one') : say('clear_ticked_many', { count: ticked.length })
      }
      action={say('clear')}
      say={say}
      onClose={onClose}
      act={() =>
        live.make({
          operation: 'clear_ticked',
          input: { list_id: list.id, item_ids: ticked.map(({ id }) => id) },
        })
      }
    />
  )
}

const Ending = ({
  here: { say, live },
  shown: { list },
  onClose,
  how,
}: InDialog & { how: 'delete' | 'leave' }) => {
  const { route } = useLocation()

  return (
    <Confirm
      title={say(how === 'delete' ? 'delete_list' : 'leave_list')}
      text={say(how === 'delete' ? 'delete_list_ask' : 'leave_list_ask', { name: list.name })}
      action={say(how === 'delete' ? 'delete_list' : 'leave_list')}
      say={say}
      onClose={onClose}
      act={async () => {
        await call(how === 'delete' ? 'delete_list' : 'leave_list', { list_id: list.id })
        route('/', true)
        await live.catchUp()
      }}
    />
  )
}

export const ListDialogs = ({
  here,
  shown,
  asked,
  onAsk,
}: {
  here: Here
  shown: ShownList
  asked: Asked
  onAsk: (what: Asked | undefined) => void
}): ComponentChildren => {
  const all = { here, shown, onClose: () => onAsk(undefined) }
  switch (asked) {
    case 'menu':
      return <Menu key="menu" {...all} onAsk={onAsk} />
    case 'settings':
      return <Settings key="settings" {...all} />
    case 'share':
      return <ShareDialog key="share" {...all} />
    case 'ica':
      return <IcaDialog key="ica" here={here} list={shown.list} onClose={all.onClose} />
    case 'clear':
      return <Clear key="clear" {...all} />
    case 'delete':
    case 'leave':
      return <Ending key={asked} {...all} how={asked} />
  }
}
