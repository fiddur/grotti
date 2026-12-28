import type { IcaLink, IcaLinkState, TextKey } from '@grotti/shared'

import type { Here } from '../here.ts'

import { momentOf } from '../dates.ts'

export const states: Record<IcaLinkState, TextKey> = {
  in_step: 'ica_in_step',
  waiting: 'ica_waiting',
  sign_in_again: 'ica_stopped',
}

export const lastTimes = (
  here: Here,
  { last_sent_at: sent, last_fetched_at: fetched }: Pick<IcaLink, 'last_sent_at' | 'last_fetched_at'>,
): string => {
  const { say } = here
  if (fetched === null) return say('ica_nothing_yet')

  return sent === null
    ? say('ica_fetched', { fetched: momentOf(fetched, here) })
    : say('ica_sent_fetched', { sent: momentOf(sent, here), fetched: momentOf(fetched, here) })
}
