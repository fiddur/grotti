import type { Outer } from '../here.ts'

import { ask, codeOf } from '../api.ts'
import { Button, Form } from '../form.tsx'
import { Outside } from '../outside.tsx'
import { NotLoaded } from '../page.tsx'
import { useAnswer, useDoing } from '../use.ts'
import { useToken } from './token.ts'

const UseLink = ({ outer: { say }, token }: { outer: Outer; token: string }) => {
  const { answer, load } = useAnswer(() => ask<{ name: string }>('POST', '/api/auth/link/read', { token }))
  const doing = useDoing(say)
  const enter = async () => {
    await ask('POST', '/api/auth/link/use', { token })
    location.replace('/account?add')
  }

  if (answer.state === 'failed') {
    return codeOf(answer.failure) === 'not_found' ? (
      <Outside title={say('link_gone')}>
        <h1>{say('link_gone')}</h1>
        <p>{say('link_gone_text')}</p>
        <a href="/sign-in">{say('to_sign_in')}</a>
      </Outside>
    ) : (
      <Outside title={say('sign_in')}>
        <NotLoaded failure={answer.failure} load={() => void load()} say={say} />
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

export const SignInLink = ({ outer }: { outer: Outer }) => {
  const token = useToken(() => location.hash.slice(1))

  return <UseLink key={token} outer={outer} token={token} />
}
