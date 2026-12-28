import type { Item, ItemPart } from '@grotti/shared'

import { adderOf, doerOf, hasId, langs } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { AmountField } from '../amount-field.tsx'
import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { Comments } from '../comments.tsx'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Form, Switch, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { KeptChoice } from '../kept.tsx'
import { MergeDialog } from '../merge.tsx'
import { amountsOf, canRemember, mergeable } from '../merging.ts'
import { isCalled, langName } from '../names-in.ts'
import { pantryOf } from '../pantry/words.ts'
import { figuresIn, figuresOf } from './figures.ts'
import { amountOf, deedOf, isMe, nameOf, whoIs } from './words.ts'

interface InItem {
  here: Here
  shown: ShownList
  item: Item
}

const Amount = ({ here, shown, item }: InItem) => (
  <AmountField
    here={here}
    label={here.say('amount')}
    now={amountOf(here, shown, item.total)}
    onAmount={(quantity) =>
      void here.live.make({
        operation: 'set_item_amount',
        input: {
          list_id: item.list_id,
          item_id: item.id,
          ...(quantity ?? { amount: null, unit: null }),
        },
      })
    }
  />
)

const Part = ({ here, shown, part }: { here: Here; shown: ShownList; part: ItemPart }) => {
  const { say } = here
  const { kind, label, url, amount, unit } = part
  const by = kind === 'need' ? doerOf({ by: part.by, did: 'needs' }) : part.by
  const by_hand = isMe(here, by) ? say('written_by_you') : say('written_by', { who: nameOf(here, by) })
  const name = label ?? (kind === 'total' ? by_hand : whoIs(here, by))

  return (
    <li>
      {label === null ? <Avatar person={by} /> : <Icon name={kind === 'need' ? 'link' : 'recipes'} />}
      <span class="grow">
        {url === null ? (
          name
        ) : (
          <a href={url} target="_blank" rel="noreferrer">
            {name}
          </a>
        )}
      </span>
      <strong>
        {amount === null ? (
          <span class="soft">{say('without_amount')}</span>
        ) : (
          amountOf(here, shown, [{ amount, unit }])
        )}
      </strong>
    </li>
  )
}

const Parts = ({ here, shown, item }: InItem) =>
  item.parts.length < 2 && item.parts.every(({ label }) => label === null) ? null : (
    <section>
      <h3>{here.say('added_from')}</h3>
      <ul class="rows small">
        {item.parts.map((part) => (
          <Part key={part.id} here={here} shown={shown} part={part} />
        ))}
      </ul>
    </section>
  )

const Details = ({ here, shown, item, onClose }: InItem & { onClose: () => void }) => {
  const { say, live, lang: spoken } = here
  const [before] = useState({ name: item.name, section_id: item.section_id ?? '' })
  const [name, setName] = useState(before.name)
  const [section_id, setSection] = useState(before.section_id)
  const change = {
    ...(name.trim() === before.name ? {} : { name: name.trim() }),
    ...(section_id === before.section_id ? {} : { section_id }),
  }
  const [remembers, setRemembers] = useState(true)
  const thing = pantryOf(here, shown.list.household_id)?.things.find(({ id }) => id === item.thing_id)
  const named = langs.find((lang) => lang === shown.list.lang)
  const isNewName = change.name !== undefined && thing !== undefined && !isCalled(thing, change.name)
  const save = () => {
    if (isNewName && named !== undefined && remembers) {
      const lang_names = [{ lang: named, name: name.trim() }]
      void live.make({ operation: 'update_thing', input: { thing_id: thing.id, lang_names } })
    }
    if (Object.keys(change).length > 0) {
      void live.make({
        operation: 'update_item',
        input: { list_id: item.list_id, item_id: item.id, ...change },
      })
    }
    onClose()
  }

  return (
    <Dialog title={say('name_and_section')} say={say} onClose={onClose}>
      <Form doing={{ problem: undefined }} onSubmit={save}>
        <TextField
          label={say('name')}
          value={name}
          onValue={setName}
          required
          pattern=".*\S.*"
          autocomplete="off"
        />
        {isNewName && named !== undefined && change.name !== '' ? (
          <Switch
            label={say('remember_name_in', { lang: langName(named, spoken) })}
            hint={say('remember_name_in_text', { name: thing.name })}
            on={remembers}
            onChange={setRemembers}
          />
        ) : null}
        <Choice
          label={say('section')}
          value={section_id}
          options={[
            { value: '', label: say('no_section') },
            ...shown.sections.map((section) => ({ value: section.id, label: section.name })),
          ]}
          onValue={setSection}
        />
        <div class="buttons">
          <Button look="main" type="submit">
            {say('save')}
          </Button>
          <Button onClick={onClose}>{say('cancel')}</Button>
        </div>
      </Form>
    </Dialog>
  )
}

const Merge = ({ here, shown, item, onClose }: InItem & { onClose: () => void }) => {
  const { list, sections } = shown
  const pantry = pantryOf(here, list.household_id)
  const sectionOf = ({ section_id }: Item) => sections.find(({ id }) => id === section_id)?.name

  return (
    <MergeDialog
      here={here}
      one={item}
      others={mergeable(shown, item)}
      textOf={(other) =>
        [amountOf(here, shown, other.to_buy), sectionOf(other)].filter((text) => text).join(', ')
      }
      amountWith={(other) => amountOf(here, shown, amountsOf(item, other))}
      canRemember={(other) => canRemember(pantry, item, other)}
      onMerge={({ id: item_id, other_id, remembers: in_pantry_too }) =>
        call('merge_items', { list_id: list.id, item_id, other_id, in_pantry_too })
      }
      onClose={onClose}
    />
  )
}

export const findItem = ({ items }: ShownList, id: string): Item | undefined =>
  items.find((item) => hasId(item, id))

export const ItemPanel = ({ here, shown, item, onLeave }: InItem & { onLeave: () => void }) => {
  const { say, live } = here
  const [asked, setAsked] = useState<'details' | 'merge'>()
  const close = () => setAsked(undefined)
  const figures = figuresOf(here, shown, item)
  const adder = adderOf(item.added_by, shown.list.fed_by)
  const section = shown.sections.find(({ id }) => id === item.section_id)?.name ?? say('without_section')

  return (
    <>
      <header>
        <button type="button" class="round to-list" aria-label={say('back_to_list')} onClick={onLeave}>
          <Icon name="back" />
        </button>
        <div class="grow">
          <h2 tabIndex={-1}>{item.name}</h2>
          <p class="soft">
            {isMe(here, adder)
              ? say('item_where_you', { section })
              : say('item_where', { section, who: nameOf(here, adder) })}
          </p>
        </div>
        <button
          type="button"
          class="round"
          aria-label={say('remove_item', { name: item.name })}
          onClick={() => {
            void live.make({
              operation: 'remove_item',
              input: { list_id: item.list_id, item_id: item.id },
            })
            onLeave()
          }}
        >
          <Icon name="trash" />
        </button>
      </header>
      {item.kept === null ? null : (
        <KeptChoice
          here={here}
          kept={item.kept}
          on={{ item_id: item.id }}
          tell={(deed) => deedOf(here, shown, deed, item.name)}
          who_sees={say('kept_everyone')}
          onRemoved={onLeave}
        />
      )}
      <Amount here={here} shown={shown} item={item} />
      {figures === undefined ? null : (
        <p class="soft">
          {figuresIn(here, figures)}
          {figures.home?.is === 'not_counted' ? (
            <>
              {'. '}
              <a href={`/pantry/things/${figures.home.thing_id}`}>{say('count_first')}</a>
            </>
          ) : null}
        </p>
      )}
      <div class="buttons">
        <Button onClick={() => setAsked('details')}>{say('name_and_section')}</Button>
        {mergeable(shown, item).length > 1 ? (
          <Button onClick={() => setAsked('merge')}>{say('merge')}</Button>
        ) : null}
      </div>
      <Parts here={here} shown={shown} item={item} />
      <section class="comments">
        <h3>{say('comments')}</h3>
        <Comments
          here={here}
          comments={item.comments}
          on={{ list_id: item.list_id, item_id: item.id }}
          none={say('no_comments')}
        />
      </section>
      {asked === 'details' ? <Details here={here} shown={shown} item={item} onClose={close} /> : null}
      {asked === 'merge' ? <Merge here={here} shown={shown} item={item} onClose={close} /> : null}
    </>
  )
}
