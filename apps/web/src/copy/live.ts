import type { ListPresence, StreamHere } from '@grotti/shared'

import type { Copy } from './copy.ts'
import type { Notes } from './made.ts'
import type { Store } from './store.ts'
import type { Contact, Outcome, Sent, Sync } from './sync.ts'
import type { Making } from './waiting.ts'

import { unsentIn, withoutWaiting, withWaiting } from './copy.ts'
import { withNoted } from './made.ts'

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
const LONGEST = 15 * 1000
const JUST_NOW = 60 * 1000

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
  notes: Notes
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
    had_waiting: boolean
    noted: Set<string>
    nth: number
    person_id: string | undefined
    open: string | null
  } = {
    now: { copy: store.now(), contact: 'asking', sent: undefined, here: [] },
    failures: 0,
    losses: 0,
    is_leaving: false,
    had_waiting: unsentIn(store.now()).length > 0,
    noted: new Set(),
    nth: 0,
    person_id: store.now().person?.id,
    open: null,
  }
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
    const was_away = was === 'asking' ? state.had_waiting : was !== 'good' || state.failures > 0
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

  const forgetKept = () => {
    const waiting = new Set(store.now().waiting.map(({ id }) => id))
    const kept = [...state.noted].filter((id) => store.keeps() || !waiting.has(id))
    notes.forget(kept)
    for (const id of kept) state.noted.delete(id)
  }

  const leftBehind = () => notes.read().filter(({ waiting }) => !state.noted.has(waiting.id))

  const takeNoted = async (isPersonSure = false): Promise<boolean> => {
    forgetKept()
    const noted = leftBehind()
    if (noted.length === 0) return false
    const { at, version } = stamp()
    const { person, waiting, clock } = await store.change((copy) => withNoted(copy, noted, version))
    if (person === null) return false
    if (isPersonSure) {
      notes.forget(noted.filter(({ person_id }) => person_id !== person.id).map((one) => one.waiting.id))
    }
    const known = new Set(waiting.map(({ id }) => id))
    const taken = noted.filter((one) => known.has(one.waiting.id))
    for (const one of taken) state.noted.add(one.waiting.id)
    forgetKept()
    if (taken.some((one) => Date.parse(one.waiting.made_at) < at + clock - JUST_NOW)) state.had_waiting = true

    return taken.length > 0
  }

  const run = async (): Promise<Outcome> => {
    if (leftBehind().length > 0) await takeNoted()
    const outcome = await sync.catchUp()
    settle(outcome)
    if (await takeNoted(outcome.contact === 'good')) void catchUp()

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
    const { person_id } = state
    if (person_id === undefined) return
    const withAll = (copy: Copy) =>
      stamps
        .filter(({ stamped }) => !copy.waiting.some(({ id }) => id === stamped.id))
        .reduce((changed, { made, stamped }) => withWaiting(changed, stamped, made, copy.waiting), copy)
    notes.write(
      withAll(store.now())
        .waiting.filter(({ id }) => ids.includes(id))
        .map((waiting) => {
          state.nth += 1

          return { person_id, nth: state.nth, waiting }
        }),
    )
    const queue = (await store.change((copy) => (copy.person?.id === person_id ? withAll(copy) : copy)))
      .waiting
    for (const { id } of queue) if (ids.includes(id)) state.noted.add(id)
    forgetKept()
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

  store.follow(() => {
    state.person_id = store.now().person?.id ?? state.person_id
    put({ copy: store.now() })
  })

  return {
    now: () => state.now,
    follow: (tell: () => void) => {
      followers.add(tell)

      return () => followers.delete(tell)
    },
    make,
    takeNoted: () => takeNoted(),
    takeLeft: async () => {
      if (await takeNoted()) void catchUp()
    },
    catchUp,
    refresh,
    leave,
    clear: async () => {
      await sync.clear()
      notes.forget(notes.read().map(({ waiting }) => waiting.id))
      state.noted.clear()
    },
    keeps: store.keeps,
    isOnlyHere: () => !store.keeps() && unsentIn(store.now()).length > 0,
    forgetSent: () => put({ sent: undefined }),
    forgetRefused: async (ids: readonly string[]) => {
      await store.change((copy) => withoutWaiting(copy, ids))
      forgetKept()
    },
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
