import { useState } from 'preact/hooks'

import type { Outer } from '../here.ts'

import { ask } from '../api.ts'
import { Button, Form } from '../form.tsx'
import { Outside } from '../outside.tsx'
import { useAnswer, useDoing } from '../use.ts'

export const SignInLink = ({ outer: { say } }: { outer: Outer }) => {
  const [token] = useState(() => location.hash.slice(1))
  const { answer } = useAnswer(() => ask<{ name: string }>('POST', '/api/auth/link/read', { token }), [token])
  const doing = useDoing(say)
  const enter = async () => {
    await ask('POST', '/api/auth/link/use', { token })
    location.replace('/account?add')
  }

  if (answer.state === 'failed') {
    return (
      <Outside title={say('link_gone')}>
        <h1>{say('link_gone')}</h1>
        <p>{say('link_gone_text')}</p>
        <a href="/sign-in">{say('to_sign_in')}</a>
      </Outside>
    )
  }

  return (
    <Outside title={say('sign_in')}>
      {answer.state === 'waiting' ? (
        <p class="soft">{say('waiting')}</p>
      ) : (
        <>
          <h1>{say('link_hello', { name: answer.value.name })}</h1>
          <Form doing={doing} onSubmit={() => void doing.run(enter, { not_found: 'link_gone' })}>
            <p>{say('link_text')}</p>
            <Button look="main" type="submit" busy={doing.busy}>
              {say('link_use')}
            </Button>
          </Form>
        </>
      )}
    </Outside>
  )
}
