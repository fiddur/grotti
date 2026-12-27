import type { OutputOf, User } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Copy } from '../copy.tsx'
import { clockOf } from '../dates.ts'
import { Button, Problem } from '../form.tsx'
import { useDoing } from '../use.ts'

export const SignInLinkFor = ({ here: { say, lang }, user }: { here: Here; user: User }) => {
  const [link, setLink] = useState<OutputOf<'make_sign_in_link'>>()
  const doing = useDoing(say)
  const make = async () => setLink(await call('make_sign_in_link', { account_id: user.id }))

  return (
    <section class="stack">
      <h3>{say('locked_out')}</h3>
      {link === undefined ? (
        <>
          <p class="hint">{say('locked_out_text')}</p>
          <div class="buttons">
            <Button icon="key" busy={doing.busy} onClick={() => void doing.run(make)}>
              {say('make_link')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Copy label={say('link_for', { name: user.name })} text={link.url} say={say} />
          <p class="hint" role="status">
            {say('link_for_text', { name: user.name, time: clockOf(link.expires_at, lang) })}
          </p>
        </>
      )}
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </section>
  )
}
