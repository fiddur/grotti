import type { Change, StreamHere } from '@grotti/shared'

import type { Later, Listen } from './live.ts'

const SILENCE = 60 * 1000

export const listenTo =
  (later: Later): Listen =>
  (open, { onHello, onRing, onHere, onLost }) => {
    const source = new EventSource(`/api/events${open === null ? '' : `?open=${encodeURIComponent(open)}`}`)
    const state = { stopWaiting: () => {} }

    const hangUp = () => {
      state.stopWaiting()
      source.close()
    }

    const lose = () => {
      hangUp()
      onLost()
    }

    const heard =
      <Said>(tell: (said: Said) => void) =>
      (event: MessageEvent<string>) => {
        state.stopWaiting()
        state.stopWaiting = later(lose, SILENCE)
        tell(JSON.parse(event.data))
      }

    source.addEventListener('hello', heard(onHello))
    source.addEventListener(
      'change',
      heard(({ seq }: Change) => onRing(seq)),
    )
    source.addEventListener(
      'start_over',
      heard(() => onRing(undefined)),
    )
    source.addEventListener(
      'here',
      heard((here: StreamHere) => onHere(here)),
    )
    source.addEventListener(
      'seen',
      heard(() => {}),
    )
    source.addEventListener('error', lose)
    state.stopWaiting = later(lose, SILENCE)

    return hangUp
  }
