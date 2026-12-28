import { isIPv6 } from 'node:net'

export interface Attempts {
  count: (key: string) => number
  add: (key: string, minutes: number) => number
  takeBack: (key: string) => void
}

const MOST_KEYS = 10_000

export const createAttempts = (now: () => Date): Attempts => {
  const held = new Map<string, { times: number; until: number }>()

  const count = (key: string): number => {
    const found = held.get(key)

    return found === undefined || found.until <= now().getTime() ? 0 : found.times
  }

  const makeRoom = () => {
    for (const [key, { until }] of held) if (until <= now().getTime()) held.delete(key)
    for (const key of held.keys()) {
      if (held.size < MOST_KEYS) return
      held.delete(key)
    }
  }

  return {
    count,
    add: (key, minutes) => {
      const times = count(key) + 1
      const until = times === 1 ? now().getTime() + minutes * 60_000 : (held.get(key)?.until ?? 0)
      if (held.size >= MOST_KEYS && !held.has(key)) makeRoom()
      held.set(key, { times, until })

      return times
    },
    takeBack: (key) => {
      const found = held.get(key)
      if (found !== undefined) held.set(key, { ...found, times: Math.max(0, found.times - 1) })
    },
  }
}

const groupsOf = (address: string): string[] => {
  const [before = '', after] = address.split('::')
  const first = before === '' ? [] : before.split(':')
  const last = after === undefined || after === '' ? [] : after.split(':')

  return [...first, ...Array.from({ length: 8 - first.length - last.length }, () => '0'), ...last]
}

export const networkOf = (address: string): string =>
  isIPv6(address) && !address.includes('.') ? groupsOf(address).slice(0, 4).join(':') : address
