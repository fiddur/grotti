export interface Watcher {
  id: string | null
  account_id: string
  list_id: string | null
  look: () => void
  end: () => void
}

const MOST_FOR_ONE = 50

export const createLive = () => {
  const watchers = new Set<Watcher>()
  const waiting = { is: false }

  const wake = (): void => {
    if (waiting.is || watchers.size === 0) return
    waiting.is = true
    setImmediate(() => {
      waiting.is = false
      for (const watcher of watchers) watcher.look()
    })
  }

  const leave = (watcher: Watcher): void => {
    if (watchers.delete(watcher) && watcher.list_id !== null) wake()
  }

  const join = (watcher: Watcher): (() => void) => {
    const own = [...watchers].filter(({ account_id }) => account_id === watcher.account_id)
    for (const oldest of own.slice(0, Math.max(0, own.length - MOST_FOR_ONE + 1))) oldest.end()
    watchers.add(watcher)
    if (watcher.list_id !== null) wake()

    return () => leave(watcher)
  }

  const openOn = (list_id: string): string[] =>
    [...watchers].filter((one) => one.list_id === list_id).map(({ account_id }) => account_id)

  const end = (account_id: string, id: string): void => {
    for (const one of watchers) if (one.account_id === account_id && one.id === id) one.end()
  }

  const close = (): void => {
    for (const one of watchers) one.end()
  }

  return { wake, join, openOn, end, close }
}

export type Live = ReturnType<typeof createLive>
