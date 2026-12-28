import type { StreamEvents } from '@grotti/shared'

import { hasRight } from '@grotti/shared'

import type { Caller } from '../gateway/handler.ts'
import type { Reading } from './summaries.ts'

import { listsSeen } from './access.ts'
import { noteHere } from './accounts.ts'
import { lastSeq } from './changes.ts'
import { changesAfter } from './feed.ts'
import { presenceOn } from './presence.ts'

export type Send = <Kind extends keyof StreamEvents>(
  kind: Kind,
  data: StreamEvents[Kind],
  id?: number,
) => boolean

const whoIsHere = ({ deps, viewer, now }: Reading): StreamEvents['here'] => ({
  lists: hasRight(viewer.rights, 'lists:read')
    ? listsSeen(deps.db, viewer)
        .map(({ list }) => ({ list_id: list.id, ...presenceOn(deps, list, now) }))
        .filter(({ here, shopping }) => here.length > 0 || shopping.length > 0)
    : [],
})

export const mayStream = ({ rights }: Reading['viewer']): boolean =>
  hasRight(rights, 'lists:read') || hasRight(rights, 'pantry:read')

export const createStream = ({
  caller,
  after,
  send,
  end,
}: {
  caller: () => Caller
  after: number | undefined
  send: Send
  end: () => void
}) => {
  const told = { seen: after, here: JSON.stringify({ lists: [] }) }

  const sendChanges = (call: Reading, from: number): boolean => {
    if (from === lastSeq(call.deps.db)) return true
    const { changes, seen, more, start_over } = changesAfter(call, from)
    told.seen = seen
    const isTaken = start_over
      ? send('start_over', { seen }, seen)
      : changes.map((one) => send('change', one, one.seq)).every(Boolean)

    return isTaken && more ? sendChanges(call, seen) : isTaken
  }

  const sendHere = (call: Reading): void => {
    const here = whoIsHere(call)
    const written = JSON.stringify(here)
    if (written === told.here) return
    told.here = written
    send('here', here)
  }

  const readingNow = (): Reading | null => {
    const { deps, now, viewer } = caller()
    if (viewer !== null && mayStream(viewer)) return { deps, now, viewer }
    end()

    return null
  }

  const look = (): void => {
    const call = readingNow()
    if (call !== null && sendChanges(call, told.seen ?? lastSeq(call.deps.db))) sendHere(call)
  }

  const start = (): void => {
    const call = readingNow()
    if (call === null) return
    const seen = told.seen ?? lastSeq(call.deps.db)
    told.seen = seen
    send('hello', { version: call.deps.config.version, seen }, seen)
    look()
  }

  const beat = (): void => {
    const call = readingNow()
    if (call === null) return
    noteHere(call.deps.db, call.viewer.account.id, call.now)
    look()
  }

  const pulse = (): void => {
    const seen = told.seen ?? 0
    send('seen', { seen }, seen)
  }

  return { start, look, beat, pulse }
}
