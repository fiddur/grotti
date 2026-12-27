import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import { Button } from './form.tsx'
import { Icon } from './icons.tsx'

interface Sorted {
  id: string
  name: string
}

type Reorder<Item> = (items: Item[], moved: Item) => Promise<unknown>

const moved = <Item,>(items: readonly Item[], from: number, to: number): Item[] => {
  const [item] = items.slice(from, from + 1)

  return item === undefined ? [...items] : items.toSpliced(from, 1).toSpliced(to, 0, item)
}

const movedTo = (say: Say, { name }: Sorted, place: number, count: number) =>
  say('moved_to', { name, place: place + 1, count })

export const Sortable = <Item extends Sorted>({
  items,
  say,
  onOrder,
  children,
}: {
  items: readonly Item[]
  say: Say
  onOrder: Reorder<Item> | undefined
  children: (item: Item) => ComponentChildren
}) => {
  const list = useRef<HTMLUListElement>(null)
  const [order, setOrder] = useState<readonly Item[]>(items)
  const [held, setHeld] = useState<string>()
  const [told, setTold] = useState('')
  const [unsaved, setUnsaved] = useState(0)
  const saving = useRef<Promise<unknown>>(Promise.resolve())
  const stepped = useRef<string>()

  useLayoutEffect(() => {
    if (unsaved === 0) setOrder(items)
  }, [items, unsaved])

  useLayoutEffect(() => {
    const place = order.findIndex(({ id }) => id === stepped.current)
    stepped.current = undefined
    list.current?.children[place]?.querySelector<HTMLElement>('.grip')?.focus()
  }, [order])

  const save = (next: Item[], item: Item, place: number) => {
    setOrder(next)
    setTold(movedTo(say, item, place, next.length))
    setUnsaved((count) => count + 1)
    saving.current = saving.current
      .then(() => onOrder?.(next, item))
      .finally(() => setUnsaved((count) => count - 1))
  }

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
      if (keeps && order[place]?.id !== item.id) save([...now.order], item, place)
      else setOrder(order)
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
    stepped.current = item.id
    save(moved(order, from, to), item, to)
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

export const MoveButtons = <Item extends Sorted>({
  items,
  item,
  busy,
  say,
  onOrder,
}: {
  items: readonly Item[]
  item: Item
  busy: boolean
  say: Say
  onOrder: Reorder<Item>
}) => {
  const [told, setTold] = useState('')
  const from = items.findIndex(({ id }) => id === item.id)
  if (items.length < 2) return null
  const go = (to: number) =>
    void onOrder(moved(items, from, to), item).then((done) => {
      if (done === true) setTold(movedTo(say, item, to, items.length))
    })

  return (
    <div class="buttons">
      <Button busy={busy} off={from <= 0} onClick={() => go(from - 1)}>
        {say('move_up')}
      </Button>
      <Button busy={busy} off={from === items.length - 1} onClick={() => go(from + 1)}>
        {say('move_down')}
      </Button>
      <small role="status">{told}</small>
    </div>
  )
}
