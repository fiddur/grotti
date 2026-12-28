import type { ListSummary } from '@grotti/shared'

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

export const IcaAgain = ({ here: { say, me, contact }, list: { ica_state, ica_through }, onAsk }: OnList) => {
  if (ica_state !== 'sign_in_again') return null
  const isMine = ica_through?.id === me.id

  return (
    <section class="notice ica-again" role="status">
      <Icon name="sync" />
      <div class="grow">
        <strong>{say(isMine ? 'ica_again' : 'ica_again_other')}</strong>
        <p>
          {say(isMine ? 'ica_again_text' : 'ica_again_other_text', {
            name: ica_through?.name ?? say('someone'),
          })}
        </p>
      </div>
      {isMine ? (
        <div class="buttons">
          <Button off={contact !== 'good'} onClick={onAsk}>
            {say('ica_sign_in')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}
