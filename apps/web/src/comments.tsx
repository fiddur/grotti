import type { Comment } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from './here.ts'

import { Avatar } from './avatar.tsx'
import { newId } from './copy/new-id.ts'
import { momentOf } from './dates.ts'
import { Button } from './form.tsx'
import { Icon } from './icons.tsx'
import { isMe, nameOf } from './lists/words.ts'

export const Comments = ({
  here,
  comments,
  on,
  none,
}: {
  here: Here
  comments: readonly Comment[]
  on: { list_id: string; item_id: string } | { thing_id: string }
  none: string
}) => {
  const { say, live } = here
  const [text, setText] = useState('')

  return (
    <>
      {comments.length === 0 ? <p class="hint">{none}</p> : null}
      <ul>
        {comments.map(({ id, by, at, text: written }) => (
          <li key={id} data-still={`comment ${id}`}>
            <Avatar person={by} />
            <div class="grow">
              <span>
                <strong>{nameOf(here, by)}</strong> <small>{momentOf(at, here)}</small>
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
          void live.make({ operation: 'add_comment', input: { ...on, id: newId(), text: text.trim() } })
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
    </>
  )
}
