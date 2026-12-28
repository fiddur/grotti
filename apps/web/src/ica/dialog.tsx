import type { IcaLink, IcaStatus, IcaUnknown, ListSummary } from '@grotti/shared'

import { Fragment } from 'preact'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Dialog } from '../dialog.tsx'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Loaded } from '../page.tsx'
import { pantryOf } from '../pantry/words.ts'
import { useAnswer, useDoing } from '../use.ts'
import { IcaPick, WhatGoesWhere } from './pick.tsx'
import { IcaSignIn } from './sign-in.tsx'
import { lastTimes, states } from './words.ts'

interface About {
  here: Here
  list: ListSummary
  onClose: () => void
}

type Loading = About & { status: IcaStatus; load: () => Promise<void> }

const Stop = ({ here, list, through, onClose }: About & Pick<IcaLink, 'through'>) => {
  const { say, me, live, contact } = here
  const doing = useDoing(say)
  if (through.id !== me.id && !list.can_manage) {
    return <p class="hint">{say('ica_stop_who', { name: through.name })}</p>
  }
  const stop = async () => {
    await call('unlink_ica_list', { list_id: list.id })
    await live.catchUp()
    onClose()
  }

  return (
    <>
      <div class="row apart">
        <p class="grow soft">{say('ica_stop_text')}</p>
        <Button busy={doing.busy} off={contact !== 'good'} onClick={() => void doing.run(stop)}>
          {say('ica_stop')}
        </Button>
      </div>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </>
  )
}

const SyncNow = ({ here: { say, live, contact }, list, load }: Loading) => {
  const doing = useDoing(say)
  const sync = async () => {
    await doing.run(() => call('sync_ica_now', { list_id: list.id }), {
      conflict: 'ica_again_other',
      other_server_failed: 'ica_failed',
    })
    await live.catchUp()
    await load()
  }

  return (
    <>
      <div class="buttons">
        <Button icon="sync" busy={doing.busy} off={contact !== 'good'} onClick={() => void sync()}>
          {say('ica_sync_now')}
        </Button>
      </div>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </>
  )
}

const Unknown = ({
  here,
  list,
  one: { item_id, name, name_there, thing_id },
  is_from_pantry,
  onClose,
}: About & { one: IcaUnknown; is_from_pantry: boolean }) => {
  const seesPantry = pantryOf(here, list.household_id) !== undefined
  const about = (
    <span class="grow">
      <strong>{name}</strong>
      {name_there === name ? null : <small>{here.say('ica_got_name', { name: name_there })}</small>}
    </span>
  )
  if (is_from_pantry && !seesPantry) return <span class="row">{about}</span>

  return (
    <a
      class="row"
      href={thing_id === null ? `/lists/${list.id}/${item_id}` : `/pantry/things/${thing_id}`}
      onClick={onClose}
    >
      {about}
      <Icon name="next" />
    </a>
  )
}

const NotKnown = ({ link: { not_placed = [] }, ...about }: About & { link: IcaLink }) => {
  const { say } = about.here
  const seesPantry = pantryOf(about.here, about.list.household_id) !== undefined
  const isFromPantry = ({ thing_id, name, name_there }: IcaUnknown) =>
    thing_id !== null || (!seesPantry && name_there !== name)
  const groups = [
    {
      text: say('ica_not_known_text'),
      is_from_pantry: false,
      all: not_placed.filter((one) => !isFromPantry(one)),
    },
    { text: say('ica_not_known_pantry_text'), is_from_pantry: true, all: not_placed.filter(isFromPantry) },
  ].filter(({ all }) => all.length > 0)

  return groups.length === 0 ? null : (
    <section class="stack">
      <h3>{say('ica_not_known')}</h3>
      {groups.map(({ text, is_from_pantry, all }) => (
        <Fragment key={text}>
          <p class="soft">{text}</p>
          <ul class="rows">
            {all.map((one) => (
              <li key={one.item_id} data-still={`not known ${one.item_id}`}>
                <Unknown {...about} one={one} is_from_pantry={is_from_pantry} />
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </section>
  )
}

const Linked = ({ link, ...all }: Loading & { link: IcaLink }) => {
  const {
    here,
    status: { available },
    load,
    onClose,
  } = all
  const { say, me, live } = here
  const { ica_name, state, through } = link
  const isMine = through.id === me.id
  const mustAgain = available && state === 'sign_in_again'

  return (
    <>
      <div class="stack">
        <p>
          <span class={state === 'in_step' ? 'chip' : 'chip warning'}>{say(states[state])}</span>
        </p>
        <h3>{say('ica_goes_with_there', { name: ica_name })}</h3>
        <p class="soft">
          {say(isMine ? 'ica_through_you' : 'ica_through', { name: through.name })} {lastTimes(here, link)}
        </p>
        {available ? null : <p class="warn">{say('ica_off')}</p>}
        {mustAgain ? (
          <p>{say(isMine ? 'ica_again_text' : 'ica_again_other_text', { name: through.name })}</p>
        ) : null}
        {available && !mustAgain ? <SyncNow {...all} /> : null}
      </div>
      {mustAgain && isMine ? (
        <IcaSignIn
          say={say}
          onCancel={onClose}
          onSignedIn={async () => {
            await live.catchUp()
            await load()
          }}
        />
      ) : (
        <>
          <NotKnown here={here} list={all.list} link={link} onClose={onClose} />
          <WhatGoesWhere here={here} />
          <p class="hint">{say('ica_when_put_away')}</p>
        </>
      )}
      <Stop here={here} list={all.list} through={through} onClose={onClose} />
    </>
  )
}

const Unlinked = ({ here, list, status: { available, signed_in }, load, onClose }: Loading) => {
  const { say } = here
  if (!available) return <p class="warn">{say('ica_off')}</p>
  if (signed_in) return <IcaPick here={here} list={list} onChanged={load} onCancel={onClose} />

  return (
    <>
      <p>{say('ica_link_text')}</p>
      <IcaSignIn say={say} onSignedIn={load} onCancel={onClose} />
    </>
  )
}

export const IcaDialog = ({ here, list, onClose }: About) => {
  const { say } = here
  const asked = useAnswer(() => call('get_ica_status', {}), [list.ica_name, list.ica_state])

  return (
    <Dialog
      title={list.ica_name === null ? say('ica_link_list', { name: list.name }) : 'ICA'}
      say={say}
      onClose={onClose}
    >
      <Loaded asked={asked} say={say}>
        {(status) => {
          const link = status.links.find(({ list_id }) => list_id === list.id)
          const all = { here, list, status, load: asked.load, onClose }

          return link === undefined ? <Unlinked {...all} /> : <Linked {...all} link={link} />
        }}
      </Loaded>
    </Dialog>
  )
}
