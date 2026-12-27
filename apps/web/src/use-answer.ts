import { useEffect, useState } from 'preact/hooks'

export type Answer<Value> = { state: 'waiting' } | { state: 'failed' } | { state: 'ready'; value: Value }

export const useAnswer = <Value>(ask: () => Promise<Value>): Answer<Value> => {
  const [answer, setAnswer] = useState<Answer<Value>>({ state: 'waiting' })

  useEffect(() => {
    ask().then(
      (value) => setAnswer({ state: 'ready', value }),
      () => setAnswer({ state: 'failed' }),
    )
  }, [ask])

  return answer
}
