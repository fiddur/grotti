import type { Item, ItemPart, Quantity } from '@grotti/shared'

import { hasId, readQuantity } from '@grotti/shared'
import { useEffect, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Typing } from './typed.ts'

import { Avatar } from '../avatar.tsx'
import { newId } from '../copy/new-id.ts'
import { momentOf } from '../dates.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Choice, Form, Problem, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { KeptChoice } from './kept.tsx'
import { afterChange, asSent, textIn, toSend, typedInto } from './typed.ts'
import { amountOf, isMe, whoIs } from './words.ts'

interface InItem {
  here: Here
  shown: ShownList
  item: Item
}

const Amount = ({ here, shown, item }: InItem) => {
  const { say, live } = here
  const now = amountOf(here, shown, item.total)
  const [typing, setTyping] = useState<Typing>()
  const [isWrong, setWrong] = useState(false)

  useEffect(() => setTyping((typed) => afterChange(typed, now)), [now])

  const save = () => {
    const text = toSend(typing, now)
    if (text === undefined) {
      setWrong(false)

      return typing?.is_sent === true ? undefined : setTyping(undefined)
    }
    const quantity: Quantity | { amount: null; unit: null } | undefined =
      text === '' ? { amount: null, unit: null } : readQuantity(text)
    setWrong(quantity === undefined)
    if (quantity === undefined) return undefined
    setTyping(asSent(text, now))

    return void live.make({
      operation: 'set_item_amount',
      input: { list_id: item.list_id, item_id: item.id, ...quantity },
    })
  }

  useEffect(() => {
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', saveHidden)

    return () => document.removeEventListener('visibilitychange', saveHidden)
  })

  return (
    <form
      data-saves
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onFocusOut={save}
    >
      <TextField
        label={say('amount')}
        value={textIn(typing, now)}
        onValue={(text) => setTyping((typed) => typedInto(typed, text, now))}
        autocomplete="off"
        maxLength={60}
        aria-invalid={isWrong}
      />
      {isWrong ? <Problem>{say('amount_wrong')}</Problem> : null}
    </form>
  )
}

const Part = ({ here, shown, part }: { here: Here; shown: ShownList; part: ItemPart }) => {
  const { say } = here
  const { kind, by, label, url, amount, unit } = part
  const by_hand = isMe(here, by) ? say('written_by_you') : say('written_by', { who: by.name })
  const name = label ?? (kind === 'total' ? by_hand : whoIs(here, by))

  return (
    <li>
      {label === null ? <Avatar person={by} /> : <Icon name="recipes" />}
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

const Comments = ({ here, item }: { here: Here; item: Item }) => {
  const { say, live } = here
  const [text, setText] = useState('')
  const place = { list_id: item.list_id, item_id: item.id }

  return (
    <section class="comments">
      <h3>{say('comments')}</h3>
      {item.comments.length === 0 ? <p class="hint">{say('no_comments')}</p> : null}
      <ul>
        {item.comments.map(({ id, by, at, text: written }) => (
          <li key={id}>
            <Avatar person={by} />
            <div class="grow">
              <span>
                <strong>{by.name}</strong> <small>{momentOf(at, here)}</small>
              </span>
              <span class="written">{written}</span>
            </div>
            {isMe(here, by) ? (
              <button
                type="button"
                class="round"
                aria-label={say('delete_comment')}
                onClick={() => void live.make({ operation: 'delete_comment', input: { comment_id: id } })}
              >
                <Icon name="cross" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <form
        class="beside"
        onSubmit={(event) => {
          event.preventDefault()
          if (text.trim() === '') return
          void live.make({ operation: 'add_comment', input: { ...place, id: newId(), text: text.trim() } })
          setText('')
        }}
      >
        <input
          aria-label={say('write_comment')}
          placeholder={say('write_comment')}
          value={text}
          maxLength={2000}
          autocomplete="off"
          enterkeyhint="send"
          onInput={({ currentTarget }) => setText(currentTarget.value)}
        />
        <Button type="submit">{say('send')}</Button>
      </form>
    </section>
  )
}

const Details = ({ here, shown, item, onClose }: InItem & { onClose: () => void }) => {
  const { say, live } = here
  const [before] = useState({ name: item.name, section_id: item.section_id ?? '' })
  const [name, setName] = useState(before.name)
  const [section_id, setSection] = useState(before.section_id)
  const change = {
    ...(name.trim() === before.name ? {} : { name: name.trim() }),
    ...(section_id === before.section_id ? {} : { section_id }),
  }
  const save = () => {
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

export const findItem = ({ items }: ShownList, id: string): Item | undefined =>
  items.find((item) => hasId(item, id))

export const ItemPanel = ({ here, shown, item, onLeave }: InItem & { onLeave: () => void }) => {
  const { say, live } = here
  const [isChanging, setChanging] = useState(false)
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
            {isMe(here, item.added_by)
              ? say('item_where_you', { section })
              : say('item_where', { section, who: item.added_by.name })}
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
        <KeptChoice here={here} shown={shown} item={item} kept={item.kept} onRemoved={onLeave} />
      )}
      <Amount here={here} shown={shown} item={item} />
      <div class="buttons">
        <Button onClick={() => setChanging(true)}>{say('name_and_section')}</Button>
      </div>
      <Parts here={here} shown={shown} item={item} />
      <Comments here={here} item={item} />
      {isChanging ? (
        <Details here={here} shown={shown} item={item} onClose={() => setChanging(false)} />
      ) : null}
    </>
  )
}
