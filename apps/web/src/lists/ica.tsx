import type { ListSummary, Say } from '@grotti/shared'

import type { Here } from '../here.ts'

import { Button } from '../form.tsx'
import { states } from '../ica/words.ts'
import { Icon } from '../icons.tsx'

interface OnList {
  here: Here
  list: ListSummary
  onAsk: () => void
}

export const IcaMark = ({ here: { say }, list: { ica_state }, onAsk }: OnList) =>
  ica_state === undefined ? null : (
    <button
      type="button"
      class={`chip wide-only${ica_state === 'in_step' ? '' : ' warning'}`}
      onClick={onAsk}
    >
      {say(states[ica_state])}
    </button>
  )

const waitsFor = (say: Say, name: string | undefined): string =>
  name === undefined ? say('ica_again_other') : say('ica_waits_for', { name })

export const IcaAgain = ({ here: { say, me, contact }, list: { ica_state, ica_through }, onAsk }: OnList) => {
  if (ica_state !== 'sign_in_again') return null
  const isMine = ica_through?.id === me.id

  return (
    <section class="ica-again" role="status" data-still="ica again">
      <Icon name="sync" />
      <strong class="grow">{isMine ? say('ica_again') : waitsFor(say, ica_through?.name)}</strong>
      {isMine ? (
        <Button look="quiet" label={say('ica_sign_in')} off={contact !== 'good'} onClick={onAsk}>
          {say('sign_in')}
        </Button>
      ) : null}
    </section>
  )
}
