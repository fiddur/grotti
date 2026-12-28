import { isSameName, nameKey } from '@grotti/shared'
import { useEffect, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'

const PAUSE = 150
const SHORTEST = 2
const MOST = 5

const useGoods = ({ contact }: Here, written: string): string[] => {
  const q = nameKey(written)
  const [found, setFound] = useState<{ q: string; names: string[] }>()

  useEffect(() => {
    if (q.length < SHORTEST || contact !== 'good') return undefined
    const stop = new AbortController()
    const timer = setTimeout(() => {
      call('find_ica_goods', { q }).then(
        ({ names }) => {
          if (!stop.signal.aborted) setFound({ q, names })
        },
        () => {},
      )
    }, PAUSE)

    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [q, contact])

  return found?.q === q ? found.names : []
}

const focusField = (picked: HTMLElement) =>
  picked.closest('.goods')?.previousElementSibling?.querySelector('input')?.focus()

export const Goods = ({
  here,
  written,
  onPick,
}: {
  here: Here
  written: string
  onPick: (name: string) => void
}) => {
  const names = useGoods(here, written)
  const isAnswered = names.length > 0 && !names.some((name) => isSameName(name, written))

  return (
    <div
      class={isAnswered ? 'goods' : 'goods only-room'}
      role="group"
      data-still="goods"
      aria-label={here.say('ica_calls_it')}
      onMouseDown={(event) => event.preventDefault()}
    >
      <span class="soft">{here.say('ica_calls_it')}</span>
      {(isAnswered ? names : []).slice(0, MOST).map((name) => (
        <button
          key={name}
          type="button"
          class="chip"
          data-still={`goods ${name}`}
          onClick={({ currentTarget }) => {
            if (currentTarget === document.activeElement) focusField(currentTarget)
            onPick(name)
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
