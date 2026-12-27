import type { Say } from '@grotti/shared'

import { useCallback, useEffect, useState } from 'preact/hooks'

import type { Problems } from './api.ts'

import { problemIn } from './api.ts'

export type Answer<Value> =
  | { state: 'waiting' }
  | { state: 'failed'; failure: unknown }
  | { state: 'ready'; value: Value }

export interface Asked<Value> {
  answer: Answer<Value>
  load: () => Promise<void>
  put: (value: Value) => void
}

export const useAnswer = <Value>(ask: () => Promise<Value>, on: readonly unknown[] = []): Asked<Value> => {
  const [answer, setAnswer] = useState<Answer<Value>>({ state: 'waiting' })
  const asking = useCallback(ask, on)
  const load = useCallback(
    () =>
      asking().then(
        (value) => setAnswer({ state: 'ready', value }),
        (failure: unknown) =>
          setAnswer((before) => (before.state === 'ready' ? before : { state: 'failed', failure })),
      ),
    [asking],
  )

  useEffect(() => {
    void load()
  }, [load])

  return {
    answer,
    load,
    put: (value: Value) => setAnswer({ state: 'ready', value }),
  }
}

export interface Doing {
  busy: boolean
  problem: string | undefined
  setProblem: (problem: string | undefined) => void
  run: (act: () => Promise<unknown>, special?: Problems) => Promise<boolean>
}

export const useDoing = (say: Say, explain: typeof problemIn = problemIn): Doing => {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()

  const run: Doing['run'] = async (act, special) => {
    setBusy(true)
    setProblem(undefined)
    try {
      await act()

      return true
    } catch (failure) {
      setProblem(explain(failure, say, special))

      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, problem, setProblem, run }
}
