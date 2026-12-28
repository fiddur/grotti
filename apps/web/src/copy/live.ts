import type { ListPresence, StreamHere } from '@grotti/shared'

import type { Copy } from './copy.ts'
import type { Notes } from './made.ts'
import type { Store } from './store.ts'
import type { Contact, Outcome, Sent, Sync } from './sync.ts'
import type { Making } from './waiting.ts'

import { unsentIn, withoutWaiting, withWaiting } from './copy.ts'

export interface LiveNow {
  copy: Copy
  contact: Contact | 'asking'
  sent: (Sent & { was_away: boolean }) | undefined
  here: ListPresence[]
}

export interface Events {
  onRing: (seq: number | undefined) => void
  onHello: () => void
  onHere: (here: StreamHere) => void
  onLost: () => void
}

export type Listen = (open: string | null, events: Events) => () => void

export type Later = (act: () => void, wait: number) => () => void

const SOON = 1000
const LONGEST = 60 * 1000

const waitAfter = (failures: number): number => Math.min(SOON * 2 ** (failures - 1), LONGEST)

export const createLive = ({
  store,
  sync,
  listen,
  later,
  stamp,
  isSeen,
  onHello,
  notes,
}: {
  store: Store
  sync: Pick<Sync, 'catchUp' | 'clear' | 'doubt'>
  listen: Listen
  later: Later
  stamp: () => { id: string; at: number; version: string }
  isSeen: () => boolean
  onHello: () => void
  notes: Pick<Notes, 'write' | 'forget'>
}) => {
  const state: {
    now: LiveNow
    failures: number
    losses: number
    running?: Promise<Outcome> | undefined
    next?: Promise<Outcome> | undefined
    stopWaiting?: (() => void) | undefined
    hangUp?: (() => void) | undefined
    is_leaving: boolean
    open: string | null
  } = {
    now: { copy: store.now(), contact: 'asking', sent: undefined, here: [] },
    failures: 0,
    losses: 0,
    is_leaving: false,
    open: null,
  }
  const had_waiting = unsentIn(store.now()).length > 0
  const followers = new Set<() => void>()

  const put = (change: Partial<LiveNow>) => {
    state.now = { ...state.now, ...change }
    for (const tell of followers) tell()
  }

  const hangUp = () => {
    state.hangUp?.()
    state.hangUp = undefined
    if (state.now.here.length > 0) put({ here: [] })
  }

  const tryAgain = (wait: number) => {
    state.stopWaiting?.()
    state.stopWaiting = later(() => void catchUp(), wait)
  }

  const listenAgain = () => {
    hangUp()
    if (state.is_leaving || !isSeen() || state.now.contact !== 'good') return
    state.hangUp = listen(state.open, {
      onHello: () => {
        state.losses = 0
        onHello()
        void catchUp()
      },
      onRing: (seq) => {
        if (seq === undefined || seq > store.now().seen) void catchUp()
      },
      onHere: ({ lists }) => put({ here: lists }),
      onLost: () => {
        hangUp()
        state.losses += 1
        tryAgain(waitAfter(state.losses))
      },
    })
  }

  const whatToTell = (sent: Sent, was: LiveNow['contact']): Pick<LiveNow, 'sent'> | undefined => {
    const was_away = was === 'asking' ? had_waiting : was !== 'good' || state.failures > 0
    const isLate = was !== 'good' && was_away && sent.count > 0

    return isLate || sent.kept.length > 0 || sent.lists_gone.length > 0
      ? { sent: { ...sent, was_away } }
      : undefined
  }

  const settle = ({ contact, sent }: Outcome) => {
    const was = state.now.contact
    const told = whatToTell(sent, was)
    state.failures = contact === 'good' ? 0 : state.failures + 1
    const isHiccup = was === 'good' && contact !== 'signed_out' && state.failures === 1
    put({ contact: isHiccup ? was : contact, ...told })
    state.stopWaiting?.()
    if (contact === 'good') {
      if (state.hangUp === undefined) listenAgain()
    } else {
      hangUp()
      if (contact !== 'signed_out') tryAgain(waitAfter(state.failures))
    }
  }

  const run = async (): Promise<Outcome> => {
    const outcome = await sync.catchUp()
    settle(outcome)

    return outcome
  }

  const catchUp = (): Promise<Outcome> => {
    if (state.running === undefined) {
      state.running = run().finally(() => {
        state.running = undefined
      })

      return state.running
    }
    state.next ??= state.running.then(() => {
      state.next = undefined

      return catchUp()
    })

    return state.next
  }

  const make = async (...all: Making[]): Promise<void> => {
    const stamps = all.map((made) => ({ made, stamped: stamp() }))
    const ids = stamps.map(({ stamped }) => stamped.id)
    const withAll = (copy: Copy) =>
      stamps.reduce((changed, { made, stamped }) => withWaiting(changed, stamped, made), copy)
    const { person, waiting } = withAll(store.now())
    if (person !== null) {
      notes.write(
        waiting.filter(({ id }) => ids.includes(id)).map((one) => ({ person_id: person.id, waiting: one })),
      )
    }
    await store.change((copy) => withAll(withoutWaiting(copy, ids)))
    notes.forget(ids)
    void catchUp()
  }

  const refresh = async (): Promise<void> => {
    sync.doubt()
    await catchUp()
  }

  const leave = async (signOut: () => Promise<unknown>): Promise<void> => {
    state.is_leaving = true
    hangUp()
    await catchUp()
    while (state.running !== undefined || state.next !== undefined) await (state.next ?? state.running)
    state.stopWaiting?.()
    try {
      await signOut()
    } catch (failure) {
      state.is_leaving = false
      void catchUp()
      throw failure
    }
  }

  store.follow(() => put({ copy: store.now() }))

  return {
    now: () => state.now,
    follow: (tell: () => void) => {
      followers.add(tell)

      return () => followers.delete(tell)
    },
    make,
    catchUp,
    refresh,
    leave,
    clear: sync.clear,
    keeps: store.keeps,
    isOnlyHere: () => !store.keeps() && unsentIn(store.now()).length > 0,
    forgetSent: () => put({ sent: undefined }),
    forgetRefused: (ids: readonly string[]) => store.change((copy) => withoutWaiting(copy, ids)),
    watch: (list_id: string | null) => {
      if (state.open === list_id) return
      state.open = list_id
      if (state.hangUp !== undefined) listenAgain()
    },
    lookAgain: () => {
      if (!isSeen()) return hangUp()
      sync.doubt()

      return void catchUp()
    },
    loseConnection: () => {
      hangUp()
      put({ contact: 'no_connection' })
      tryAgain(SOON * 5)
    },
  }
}

export type Live = ReturnType<typeof createLive>
