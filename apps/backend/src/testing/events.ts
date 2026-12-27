import type { StreamEvents } from '@grotti/shared'

import type { Someone } from './people.ts'

interface Happened {
  kind: string
  id: number | null
  data: unknown
}

const readEvent = (text: string): Happened => {
  const fields = Object.fromEntries(
    text.split('\n').map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]),
  )

  return {
    kind: fields['event'] ?? '',
    id: fields['id'] === undefined ? null : Number(fields['id']),
    data: JSON.parse(fields['data'] ?? 'null'),
  }
}

export const openEvents = async (
  address: string,
  { token }: Someone,
  {
    query = '',
    headers = {},
    by = 'session',
  }: {
    query?: string
    headers?: Record<string, string>
    by?: 'session' | 'app'
  } = {},
) => {
  const stopping = new AbortController()
  const answer = await fetch(`${address}/api/events${query}`, {
    signal: stopping.signal,
    headers: {
      ...(by === 'session' ? { cookie: `grotti_session=${token}` } : { authorization: `Bearer ${token}` }),
      ...headers,
    },
  })
  const waiting: Happened[] = []
  const state = { ended: false, wake: () => {} }

  const listen = async () => {
    const decoder = new TextDecoder()
    let rest = ''
    try {
      for await (const chunk of answer.body ?? []) {
        const parts = `${rest}${decoder.decode(chunk, { stream: true })}`.split('\n\n')
        rest = parts.pop() ?? ''
        waiting.push(...parts.map(readEvent))
        state.wake()
      }
    } catch {
      state.ended = true
    }
    state.ended = true
    state.wake()
  }
  const listening = answer.ok ? listen() : Promise.resolve()

  const next = async (): Promise<Happened> => {
    while (waiting.length === 0) {
      if (state.ended) throw new Error('The stream has ended')
      await new Promise<void>((resolve) => {
        state.wake = resolve
      })
    }
    const [first] = waiting.splice(0, 1)
    if (first === undefined) throw new Error('Nothing has happened')

    return first
  }

  const nextOf = async <Kind extends keyof StreamEvents>(kind: Kind): Promise<StreamEvents[Kind]> => {
    for (;;) {
      const happened = await next()
      if (happened.kind === kind) return JSON.parse(JSON.stringify(happened.data))
    }
  }

  return {
    status: answer.status,
    headers: answer.headers,
    next,
    nextOf,
    ended: listening,
    left: waiting,
    stop: () => stopping.abort(),
  }
}
