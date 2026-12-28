import type { InputOf } from '@grotti/shared'

import { useRef } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { Button, Problem } from '../form.tsx'
import { useDoing } from '../use.ts'
import { pictureFrom } from './picture-file.ts'

export const Picture = ({ here: { say, me, state, contact, refresh, live } }: { here: Here }) => {
  const doing = useDoing(say)
  const input = useRef<HTMLInputElement>(null)
  const { picture, google_picture } = me
  const isOff = contact !== 'good'

  const show = (change: () => Promise<unknown>) =>
    doing.run(async () => {
      await change()
      await refresh()
      await live.catchUp()
    })
  const choose = (from: InputOf<'choose_picture'>['from']) =>
    void show(() => call('choose_picture', { from }))
  const take = async (file: File) => {
    const image = await pictureFrom(file).catch(() => undefined)
    if (image === undefined) doing.setProblem(say('picture_unreadable'))
    else await show(() => call('set_picture', { image }))
  }

  return (
    <div class="field">
      <div class="own-picture">
        <Avatar person={me} large />
        <div class="buttons" role="group" aria-label={say('picture')}>
          <Button busy={doing.busy} off={isOff} onClick={() => input.current?.click()}>
            {say('choose_picture')}
          </Button>
          {google_picture === undefined ? null : (
            <Button
              busy={doing.busy}
              off={isOff || google_picture === picture}
              onClick={() => choose('google')}
            >
              {say('use_google_picture')}
            </Button>
          )}
          <Button
            busy={doing.busy}
            off={isOff || picture === undefined}
            onClick={() => choose(google_picture === undefined ? 'google' : 'letter')}
          >
            {say('remove_picture')}
          </Button>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={say('choose_picture')}
        onChange={({ currentTarget }) => {
          const file = currentTarget.files?.[0]
          if (file !== undefined) void take(file)
          currentTarget.value = ''
        }}
      />
      <p class="hint">{say(state.google ? 'picture_text_google' : 'picture_text')}</p>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </div>
  )
}
