import { useEffect, useState } from 'preact/hooks'

import type { Answer } from '../use.ts'

export interface Latest<Value> {
  answer: Answer<Value>
  is_waiting: boolean
  load: () => void
}

export const useLatest = <Value>(
  ask: () => Promise<Value>,
  on: readonly unknown[],
  patience: number,
): Latest<Value> => {
  const [answer, setAnswer] = useState<Answer<Value>>({ state: 'waiting' })
  const [is_waiting, setWaiting] = useState(true)
  const [times, setTimes] = useState(0)

  useEffect(() => {
    const later = new AbortController()
    const say = (next: Answer<Value>) => {
      if (later.signal.aborted) return
      setAnswer(next)
      setWaiting(false)
    }
    const start = () =>
      void ask().then(
        (value) => say({ state: 'ready', value }),
        (failure: unknown) => say({ state: 'failed', failure }),
      )
    setWaiting(true)
    const timer = setTimeout(start, answer.state === 'waiting' ? 0 : patience)

    return () => {
      clearTimeout(timer)
      later.abort()
    }
  }, [...on, times])

  return { answer, is_waiting, load: () => setTimes(times + 1) }
}
