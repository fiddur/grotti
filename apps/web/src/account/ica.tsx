import type { IcaLink, IcaStatus } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Confirm, Dialog } from '../dialog.tsx'
import { Button, Choice, Problem } from '../form.tsx'
import { IcaPick } from '../ica/pick.tsx'
import { IcaSignIn } from '../ica/sign-in.tsx'
import { lastTimes, states } from '../ica/words.ts'
import { Card } from '../page.tsx'
import { useAnswer } from '../use.ts'

const Pair = ({ here, link }: { here: Here; link: IcaLink }) => {
  const { say, lists } = here
  const list = lists.find((one) => one.list.id === link.list_id)?.list
  if (list === undefined) return null

  return (
    <li data-still={`ica ${list.id}`}>
      <span class="grow">
        <a href={`/lists/${list.id}`}>{say('ica_pair', { here: list.name, there: link.ica_name })}</a>
        <small>
          {say(states[link.state])}. {lastTimes(here, link)}
        </small>
      </span>
    </li>
  )
}

const LinkOne = ({
  here,
  onChanged,
  onClose,
}: {
  here: Here
  onChanged: () => Promise<unknown>
  onClose: () => void
}) => {
  const { say, lists } = here
  const free = lists.map(({ list }) => list).filter(({ ica_name }) => ica_name === null)
  const [chosen, setChosen] = useState(free[0]?.id ?? '')
  const list = free.find(({ id }) => id === chosen)

  return (
    <Dialog title={say('ica_link_one')} say={say} onClose={onClose}>
      <Choice
        label={say('ica_which_here')}
        value={chosen}
        options={free.map(({ id, name }) => ({ value: id, label: name }))}
        onValue={setChosen}
      />
      {list === undefined ? null : (
        <IcaPick here={here} list={list} onChanged={onChanged} onLinked={onClose} onCancel={onClose} />
      )}
    </Dialog>
  )
}

type Asked = 'sign_in' | 'link' | 'sign_out'

const Dialogs = ({
  here,
  asked,
  load,
  onClose,
}: {
  here: Here
  asked: Asked
  load: () => Promise<void>
  onClose: () => void
}) => {
  const { say, live } = here
  if (asked === 'link') return <LinkOne here={here} onClose={onClose} onChanged={load} />
  if (asked === 'sign_out') {
    return (
      <Confirm
        title={say('ica_sign_out')}
        text={say('ica_sign_out_text')}
        action={say('ica_sign_out')}
        say={say}
        onClose={onClose}
        act={async () => {
          await call('disconnect_ica', {})
          await live.catchUp()
          await load()
        }}
      />
    )
  }

  return (
    <Dialog title={say('ica_sign_in')} say={say} onClose={onClose}>
      <IcaSignIn
        say={say}
        onCancel={onClose}
        onSignedIn={async () => {
          await live.catchUp()
          await load()
          onClose()
        }}
      />
    </Dialog>
  )
}

const Buttons = ({
  here: { say, lists, contact },
  status: { available, signed_in },
  mine,
  onAsk,
}: {
  here: Here
  status: IcaStatus
  mine: IcaLink[]
  onAsk: (what: Asked) => void
}) => {
  const isOff = contact !== 'good'
  const canLink = available && signed_in && lists.some(({ list }) => list.ica_name === null)

  return (
    <div class="buttons" data-still="ica buttons">
      {available && !signed_in ? (
        <Button look="main" off={isOff} onClick={() => onAsk('sign_in')}>
          {say('ica_sign_in')}
        </Button>
      ) : null}
      {canLink ? (
        <Button icon="link" off={isOff} onClick={() => onAsk('link')}>
          {say(mine.length === 0 ? 'ica_link_one' : 'ica_link_another')}
        </Button>
      ) : null}
      {signed_in || mine.length > 0 ? (
        <Button off={isOff} onClick={() => onAsk('sign_out')}>
          {say('ica_sign_out')}
        </Button>
      ) : null}
    </div>
  )
}

const Account = ({ here, status, load }: { here: Here; status: IcaStatus; load: () => Promise<void> }) => {
  const { say, me } = here
  const { available, signed_in, links } = status
  const [asked, setAsked] = useState<Asked>()
  const mine = links.filter(({ through }) => through.id === me.id)
  const mustAgain = !signed_in && mine.length > 0
  if (!available && !signed_in && mine.length === 0) return null

  return (
    <Card
      still="ica card"
      title="ICA"
      text={say('ica_account_text')}
      action={
        signed_in || mustAgain ? (
          <span class={signed_in ? 'chip' : 'chip warning'}>
            {say(signed_in ? 'ica_signed_in' : 'ica_stopped')}
          </span>
        ) : undefined
      }
    >
      {available ? null : <p class="warn">{say('ica_off')}</p>}
      {available && mustAgain ? (
        <p>
          <strong>{say('ica_again')}.</strong> {say('ica_notice_again_text')}
        </p>
      ) : null}
      {mine.length === 0 ? null : (
        <ul class="rows">
          {mine.map((link) => (
            <Pair key={link.list_id} here={here} link={link} />
          ))}
        </ul>
      )}
      <Buttons here={here} status={status} mine={mine} onAsk={setAsked} />
      {asked === undefined ? null : (
        <Dialogs here={here} asked={asked} load={load} onClose={() => setAsked(undefined)} />
      )}
    </Card>
  )
}

export const IcaCard = ({ here }: { here: Here }) => {
  const { say, lists, state } = here
  const known = lists.map(({ list: { id, ica_name, ica_state } }) => `${id} ${ica_name} ${ica_state}`).join()
  const { answer, load } = useAnswer(() => call('get_ica_status', {}), [known])
  if (answer.state === 'ready') return <Account here={here} status={answer.value} load={load} />
  if (answer.state === 'waiting' || !state.offers_ica) return null

  return (
    <Card title="ICA" still="ica card">
      <Problem>{say('load_failed')}</Problem>
    </Card>
  )
}
