import type { Live } from './live.ts'
import type { Neighbours } from './store.ts'

import { ANSWERED, call, send, SIGNED_OUT, signInState } from '../api.ts'
import { inOneTab } from './alone.ts'
import { clockAfter } from './clock.ts'
import { listenTo } from './events.ts'
import { createLive } from './live.ts'
import { isNote, notesIn } from './made.ts'
import { newId } from './new-id.ts'
import { databaseShelf } from './shelf.ts'
import { createStore } from './store.ts'
import { createSync } from './sync.ts'

const neighbours = (): Neighbours => {
  const channel = new BroadcastChannel('grotti')

  return {
    tell: () => channel.postMessage('changed'),
    listen: (hear) => channel.addEventListener('message', hear),
  }
}

const later = (act: () => void, wait: number) => {
  const timer = setTimeout(act, wait)

  return () => clearTimeout(timer)
}

const TIME_TO_SAVE = 1000

const isSeen = (): boolean => document.visibilityState === 'visible'

export const startLive = async (version: string, onHello: () => void): Promise<Live> => {
  const shelf = databaseShelf(version, newId)
  globalThis.addEventListener('pagehide', shelf.rest)
  globalThis.addEventListener('pageshow', shelf.wake)
  const notes = notesIn(() => localStorage)
  const first = await shelf.change((copy) => copy)
  const store = createStore(shelf, first, neighbours())
  const sync = createSync({
    store,
    server: { call, send, signInState },
    build: new URL(import.meta.url).pathname,
    now: () => new Date(),
    alone: inOneTab(),
  })
  const live = createLive({
    store,
    sync,
    listen: listenTo(later),
    later,
    stamp: () => ({ id: newId(), at: Date.now(), version }),
    isSeen,
    onHello,
    notes,
  })
  await live.takeNoted()

  document.addEventListener('visibilitychange', live.lookAgain)
  globalThis.addEventListener('storage', ({ key, newValue }) => {
    if (isNote(key) && newValue !== null) later(() => void live.takeLeft(), TIME_TO_SAVE)
  })
  globalThis.addEventListener('online', live.lookAgain)
  globalThis.addEventListener('offline', live.loseConnection)
  globalThis.addEventListener(SIGNED_OUT, () => void live.refresh())
  globalThis.addEventListener(ANSWERED, (event) => {
    if (!(event instanceof CustomEvent)) return
    const clock = clockAfter(store.now().clock, event.detail, Date.now())
    if (clock !== store.now().clock) void store.change((copy) => ({ ...copy, clock }))
  })
  void live.catchUp()

  return live
}
