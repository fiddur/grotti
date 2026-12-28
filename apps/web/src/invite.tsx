import type { OutputOf } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from './here.ts'

import { call } from './api.ts'
import { Copy } from './copy.tsx'
import { dayOf } from './dates.ts'
import { Dialog } from './dialog.tsx'
import { Button, Form, Problem, Switch, TextField } from './form.tsx'
import { Qr } from './qr.tsx'
import { useAnswer, useDoing } from './use.ts'

export type InviteTo =
  | { to: 'server'; name: string }
  | { to: 'household'; household_id: string; name: string }
  | { to: 'list'; list_id: string; name: string }

type Made = OutputOf<'create_invite'>

const NewLink = ({ here: { say, lang }, made }: { here: Here; made: Made }) => {
  const { invite, url, emailed } = made

  return (
    <div class="stack">
      {invite.email === null ? null : emailed ? (
        <p role="status">{say('invite_emailed', { email: invite.email })}</p>
      ) : (
        <Problem>{say('invite_not_emailed')}</Problem>
      )}
      <Copy label={say('link_to_give')} text={url} say={say} />
      <p class="hint">
        {say(invite.for_many === true ? 'invite_link_many_text' : 'invite_link_text', {
          date: dayOf(invite.expires_at, lang),
        })}
      </p>
      <div class="scan">
        <Qr text={url} label={say('invite_scan')} />
        <p>{say('invite_scan')}</p>
      </div>
    </div>
  )
}

const targetOf = (target: InviteTo) => {
  switch (target.to) {
    case 'server':
      return { to: target.to }
    case 'household':
      return { to: target.to, household_id: target.household_id }
    case 'list':
      return { to: target.to, list_id: target.list_id }
  }
}

const invitesFor = (target: InviteTo) =>
  target.to === 'household'
    ? { household_id: target.household_id }
    : target.to === 'list'
      ? { list_id: target.list_id }
      : {}

const texts = {
  server: 'invite_server_text',
  household: 'invite_household_text',
  list: 'invite_list_text',
} as const

const Waiting = ({ here, target, except }: { here: Here; target: InviteTo; except: string | undefined }) => {
  const { say, lang } = here
  const { answer, load } = useAnswer(() => call('list_invites', invitesFor(target)), [except])
  const doing = useDoing(say)
  if (answer.state !== 'ready') return null
  const invites = answer.value.invites.filter(({ id }) => id !== except)
  if (invites.length === 0) return null

  return (
    <section>
      <h3>{say('invites_open')}</h3>
      <ul class="rows">
        {invites.map(({ id, email, made_by, expires_at, for_many }) => {
          const until = say(for_many === true ? 'invite_made_many' : 'invite_made', {
            who: made_by?.name ?? say('someone'),
            date: dayOf(expires_at, lang),
          })

          return (
            <li key={id}>
              <span class="grow">
                {email === null ? null : <strong>{email}</strong>}
                <small>{until}</small>
              </span>
              <Button
                busy={doing.busy}
                onClick={() =>
                  void doing.run(async () => {
                    await call('revoke_invite', { invite_id: id })
                    await load()
                  })
                }
              >
                {say('invite_stop')}
              </Button>
            </li>
          )
        })}
      </ul>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </section>
  )
}

export const Invite = ({ here, target }: { here: Here; target: InviteTo }) => {
  const { say, state } = here
  const [email, setEmail] = useState('')
  const [isForMany, setForMany] = useState(target.to === 'household')
  const [made, setMade] = useState<Made>()
  const doing = useDoing(say)
  const invite = (given: { email?: string; for_many?: boolean }) =>
    void doing.run(
      async () => setMade(await call('create_invite', { ...targetOf(target), ...given })),
      target.to === 'server' ? { conflict: 'server_takes_nobody' } : {},
    )

  return (
    <>
      <p class="soft">{say(texts[target.to])}</p>
      {state.who_can_join === 'nobody' ? (
        <p class="warn">{say(target.to === 'server' ? 'server_takes_nobody' : 'only_with_account')}</p>
      ) : null}
      {made === undefined ? (
        <>
          {target.to === 'household' ? (
            <Switch
              label={say('invite_for_many')}
              hint={say('invite_for_many_text')}
              on={isForMany}
              onChange={setForMany}
            />
          ) : null}
          <Button
            look="main"
            icon="link"
            busy={doing.busy}
            onClick={() => invite(isForMany ? { for_many: true } : {})}
          >
            {say('invite_by_link')}
          </Button>
          {state.sends_email ? (
            <Form doing={{ problem: undefined }} onSubmit={() => invite({ email })}>
              <TextField
                label={say('email')}
                type="email"
                value={email}
                onValue={setEmail}
                required
                autocomplete="off"
              />
              <div class="buttons">
                <Button type="submit" busy={doing.busy}>
                  {say('invite_by_email')}
                </Button>
              </div>
            </Form>
          ) : null}
          {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
        </>
      ) : (
        <>
          <NewLink here={here} made={made} />
          <div class="buttons">
            <Button
              icon="plus"
              onClick={() => {
                setMade(undefined)
                setEmail('')
              }}
            >
              {say('invite_another')}
            </Button>
          </div>
        </>
      )}
      <Waiting here={here} target={target} except={made?.invite.id} />
    </>
  )
}

export const InviteDialog = ({
  here,
  target,
  onClose,
}: {
  here: Here
  target: InviteTo
  onClose: () => void
}) => (
  <Dialog title={here.say('invite_to', { name: target.name })} say={here.say} onClose={onClose}>
    <Invite here={here} target={target} />
  </Dialog>
)
