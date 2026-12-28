import type { Change, StreamHere } from '@grotti/shared'

import type { Later, Listen } from './live.ts'

import { newId } from './new-id.ts'

const SILENCE = 20 * 1000

export const listenTo =
  (later: Later): Listen =>
  (open, { onHello, onRing, onHere, onLost }) => {
    const stream = newId()
    const asked = new URLSearchParams(open === null ? { stream } : { stream, open })
    const source = new EventSource(`/api/events?${asked}`)
    const state = { stopWaiting: () => {} }

    const hangUp = () => {
      state.stopWaiting()
      source.close()
      if ('sendBeacon' in navigator) {
        navigator.sendBeacon(`/api/events/end?${new URLSearchParams({ stream })}`)
      }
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
