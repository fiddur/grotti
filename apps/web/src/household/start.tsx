import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Button, Form, Problem, TextField } from '../form.tsx'
import { useDoing } from '../use.ts'

export const StartHousehold = ({ here, onDone }: { here: Here; onDone?: () => void }) => {
  const { say, refresh, choose } = here
  const [name, setName] = useState('')
  const doing = useDoing(say)
  const start = async () => {
    const { id } = await call('create_household', { name })
    await refresh()
    choose(id)
    onDone?.()
  }

  return (
    <Form doing={doing} onSubmit={() => void doing.run(start)}>
      <TextField
        label={say('household_name')}
        hint={say('household_name_text')}
        value={name}
        onValue={setName}
        required
        autocomplete="off"
      />
      <div class="buttons">
        <Button look="main" type="submit" busy={doing.busy}>
          {say('start_household')}
        </Button>
      </div>
    </Form>
  )
}

const tokenIn = (typed: string): string | undefined => {
  if (!URL.canParse(typed.trim())) return undefined
  const { origin, pathname, hash } = new URL(typed.trim())

  return origin === location.origin && pathname === '/join' && hash.length > 1 ? hash : undefined
}

export const UseInvitation = ({ here: { say } }: { here: Here }) => {
  const [link, setLink] = useState('')
  const [isWrong, setWrong] = useState(false)
  const open = () => {
    const token = tokenIn(link)
    setWrong(token === undefined)
    if (token !== undefined) location.assign(`/join${token}`)
  }

  return (
    <Form doing={{ problem: undefined }} onSubmit={open}>
      <TextField
        label={say('invitation_link')}
        value={link}
        onValue={setLink}
        required
        autocomplete="off"
        maxLength={1000}
      />
      {isWrong ? <Problem>{say('not_an_invitation')}</Problem> : null}
      <div class="buttons">
        <Button type="submit">{say('continue')}</Button>
      </div>
    </Form>
  )
}
