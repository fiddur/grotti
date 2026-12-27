import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect, useRef, useState } from 'preact/hooks'

import { Icon } from './icons.tsx'

interface Sorted {
  id: string
  name: string
}

const moved = <Item,>(items: readonly Item[], from: number, to: number): Item[] => {
  const [item] = items.slice(from, from + 1)

  return item === undefined ? [...items] : items.toSpliced(from, 1).toSpliced(to, 0, item)
}

export const Sortable = <Item extends Sorted>({
  items,
  say,
  onOrder,
  children,
}: {
  items: readonly Item[]
  say: Say
  onOrder: ((items: Item[], moved: Item) => void) | undefined
  children: (item: Item) => ComponentChildren
}) => {
  const list = useRef<HTMLUListElement>(null)
  const [order, setOrder] = useState<readonly Item[]>(items)
  const [held, setHeld] = useState<string>()
  const [told, setTold] = useState('')

  useEffect(() => setOrder(items), [items])

  const tell = (item: Item, place: number) =>
    setTold(say('moved_to', { name: item.name, place: place + 1, count: items.length }))

  const drag = (item: Item) => {
    const now = { order }
    setHeld(item.id)

    const follow = ({ clientY }: PointerEvent) => {
      const from = now.order.findIndex(({ id }) => id === item.id)
      const rows = [...(list.current?.children ?? [])].map((row) => row.getBoundingClientRect())
      const to = rows.filter(({ top, height }, place) => place !== from && clientY > top + height / 2).length
      if (to === from) return
      now.order = moved(now.order, from, to)
      setOrder(now.order)
    }

    const stop = new AbortController()
    const end = (keeps: boolean) => {
      stop.abort()
      setHeld(undefined)
      const place = now.order.findIndex(({ id }) => id === item.id)
      if (!keeps || items[place]?.id === item.id) {
        setOrder(items)

        return
      }
      tell(item, place)
      onOrder?.([...now.order], item)
    }
    const { signal } = stop
    globalThis.addEventListener('pointermove', follow, { signal })
    globalThis.addEventListener('pointerup', () => end(true), { signal })
    globalThis.addEventListener('pointercancel', () => end(false), { signal })
  }

  const step = (item: Item, by: number) => {
    const from = order.findIndex(({ id }) => id === item.id)
    const to = from + by
    if (to < 0 || to >= order.length) return
    const next = moved(order, from, to)
    setOrder(next)
    tell(item, to)
    onOrder?.(next, item)
  }

  return (
    <>
      <ul class="rows" ref={list}>
        {order.map((item) => (
          <li key={item.id} class={held === item.id ? 'held' : undefined}>
            {onOrder === undefined ? null : (
              <button
                type="button"
                class="grip"
                aria-label={say('move', { name: item.name })}
                onPointerDown={(event) => {
                  if (event.button === 0) drag(item)
                }}
                onKeyDown={(event) => {
                  const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
                  if (by === 0) return
                  event.preventDefault()
                  step(item, by)
                }}
              >
                <Icon name="grip" />
              </button>
            )}
            {children(item)}
          </li>
        ))}
      </ul>
      <p class="unseen" aria-live="polite">
        {told}
      </p>
    </>
  )
}
