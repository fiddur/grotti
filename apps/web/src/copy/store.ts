import type { Copy } from './copy.ts'
import type { Shelf, Work } from './shelf.ts'

export interface Store {
  now: () => Copy
  keeps: () => boolean
  change: (work: Work) => Promise<Copy>
  look: () => Promise<Copy>
  follow: (tell: () => void) => () => void
}

export interface Neighbours {
  tell: () => void
  listen: (hear: () => void) => void
}

export const createStore = (shelf: Shelf, first: Copy, neighbours?: Neighbours): Store => {
  const state = { copy: first }
  const followers = new Set<() => void>()

  const put = (copy: Copy) => {
    if (copy === state.copy) return
    state.copy = copy
    for (const tell of followers) tell()
  }

  const change = async (work: Work) => {
    const before = state.copy
    const copy = await shelf.change(work)
    put(copy)
    if (copy !== before) neighbours?.tell()

    return copy
  }

  const look = async () => {
    const copy = await shelf.change((held) => held)
    put(copy)

    return copy
  }

  neighbours?.listen(() => void look())

  return {
    now: () => state.copy,
    keeps: shelf.keeps,
    change,
    look,
    follow: (tell) => {
      followers.add(tell)

      return () => followers.delete(tell)
    },
  }
}
