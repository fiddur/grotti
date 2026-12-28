import { afterEach, expect, it, vi } from 'vitest'

import { listenTo } from './events.ts'

const start = (navigator: object) => {
  const waits: number[] = []
  const addresses: string[] = []
  const source = { is_open: true, lose: () => {} }
  vi.stubGlobal('navigator', navigator)
  vi.stubGlobal('EventSource', function (address: string) {
    addresses.push(address)

    return {
      addEventListener: (kind: string, hear: () => void) => {
        if (kind === 'error') source.lose = hear
      },
      close: () => {
        source.is_open = false
      },
    }
  })
  const onLost = vi.fn()
  const hangUp = listenTo((_, wait) => {
    waits.push(wait)

    return () => {}
  })('list', { onHello: () => {}, onRing: () => {}, onHere: () => {}, onLost })

  return { addresses, waits, source, hangUp, onLost }
}

afterEach(() => vi.unstubAllGlobals())

it('tells the server which stream it leaves, and waits 20 seconds for a silent one', () => {
  const sendBeacon = vi.fn()
  const { addresses, waits, source, hangUp } = start({ sendBeacon })
  const stream = new URL(addresses[0] ?? '', 'https://grotti.example.org').searchParams.get('stream')
  expect(waits).toEqual([20_000])
  hangUp()

  expect(source.is_open).toBe(false)
  expect(stream).toMatch(/.{16}/)
  expect(sendBeacon.mock.calls).toEqual([[`/api/events/end?stream=${stream}`]])
})

it('leaves a stream also where the browser cannot say so', () => {
  const { source, onLost } = start({})
  source.lose()

  expect(source.is_open).toBe(false)
  expect(onLost).toHaveBeenCalledTimes(1)
})
