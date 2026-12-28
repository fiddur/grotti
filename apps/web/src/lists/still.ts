import type { Lang } from '@grotti/shared'
import type { RefObject } from 'preact'

import { hasId } from '@grotti/shared'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { PlacedGroup } from './places.ts'

import { groupsOf } from './groups.ts'
import { inTheirPlaces, isMoved, isSame, placed } from './places.ts'

export const STILL = 4000

const ELSEWHERE = 1000

export const createStill = (now: () => number) => {
  const state: {
    places: PlacedGroup[] | undefined
    landed: readonly string[]
    until: number
    free_until: number
    is_due: boolean
  } = {
    places: undefined,
    landed: [],
    until: 0,
    free_until: 0,
    is_due: false,
  }
  const isFree = () => state.is_due || now() < state.free_until

  return {
    show: (
      shown: ShownList,
      lang: Lang,
      landed: readonly string[] = [],
    ): { groups: PlacedGroup[]; has_moved: boolean; has_landed: boolean } => {
      const next = placed(groupsOf(shown, lang, landed))
      const { places } = state
      const there = landed.filter(
        (id) => state.landed.includes(id) || shown.items.some((item) => hasId(item, id)),
      )
      const has_landed = there.some((id) => !state.landed.includes(id))
      const is_done = there.length === 0 && state.landed.length > 0
      if (has_landed || is_done) {
        state.until = 0
        state.is_due = true
      }
      state.landed = there
      if (places !== undefined && now() >= state.until && !isFree() && isMoved(places, next)) {
        state.until = now() + STILL
      }
      const isHeld = places !== undefined && now() < state.until
      const groups = isHeld ? inTheirPlaces(places, shown) : next
      state.is_due = false
      state.places = groups

      return { groups, has_moved: places !== undefined && !isSame(places, groups), has_landed }
    },
    touch: () => {
      state.until = now() + STILL
      state.free_until = 0
    },
    scroll: () => {
      if (!isFree()) state.until = now() + STILL
    },
    left: () => Math.max(state.until - now(), 0),
    settle: () => {
      state.until = 0
      state.is_due = true
    },
    leave: (): boolean => {
      const wasHeld = now() < state.until
      state.until = 0
      state.free_until = now() + ELSEWHERE

      return wasHeld
    },
  }
}

interface Spot {
  key: string
  top: number
  height: number
}

const spotsIn = (rows: HTMLElement | null): Spot[] =>
  [...(rows?.querySelectorAll<HTMLElement>('[data-still]') ?? [])].map((row) => {
    const { top, height } = row.getBoundingClientRect()

    return { key: row.dataset['still'] ?? '', top, height }
  })

const focusedIn = (rows: HTMLElement | null): string | undefined => {
  const { activeElement } = document
  const row = rows?.contains(activeElement) === true ? activeElement?.closest('.thing') : undefined
  if (row === undefined || row === null) return undefined

  return `#${row.id} ${activeElement?.matches('.open-it') === true ? '.open-it' : '.tick-off'}`
}

const inSight = ({ top, height }: Spot): boolean => height > 0 && top + height > 0 && top < innerHeight

export const useStill = (
  shown: ShownList,
  lang: Lang,
  landed: readonly string[],
): { groups: PlacedGroup[]; rows: RefObject<HTMLDivElement> } => {
  const [still] = useState(() => createStill(() => performance.now()))
  const [, look] = useState(0)
  const rows = useRef<HTMLDivElement>(null)
  const touched_at = useRef<number>()
  const { groups, has_moved, has_landed } = still.show(shown, lang, landed)
  const before = has_moved && !has_landed ? spotsIn(rows.current).filter(inSight) : []

  const focused = has_moved ? focusedIn(rows.current) : undefined

  useLayoutEffect(() => {
    if (focused !== undefined && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true })
    }
    if (before.length === 0) return
    const { current: y } = touched_at
    const after = new Map(spotsIn(rows.current).map(({ key, top }) => [key, top]))
    const nearest =
      y === undefined
        ? before
        : before.toSorted((one, other) => Math.abs(one.top - y) - Math.abs(other.top - y))
    const kept = nearest.find(({ key }) => after.has(key))
    if (kept !== undefined) scrollBy(0, (after.get(kept.key) ?? kept.top) - kept.top)
  })

  useEffect(() => {
    const wait = still.left()
    if (wait === 0) return undefined
    const timer = { id: 0 }
    const settle = () => {
      const more = still.left()
      if (more > 0) timer.id = window.setTimeout(settle, more)
      else {
        still.settle()
        look((times) => times + 1)
      }
    }
    timer.id = window.setTimeout(settle, wait)

    return () => clearTimeout(timer.id)
  })

  useEffect(() => {
    const leave = () => {
      if (still.leave()) look((times) => times + 1)
    }
    const use = (event: Event) => {
      const isInRows = event.target instanceof Node && rows.current?.contains(event.target)
      if (isInRows !== true) {
        if (event.type === 'click' || event.type === 'keydown') setTimeout(leave)

        return
      }
      if (event instanceof PointerEvent) touched_at.current = event.clientY
      still.touch()
    }
    const hide = () => {
      if (document.visibilityState === 'hidden') leave()
    }
    const kinds = ['pointerdown', 'pointermove', 'keydown', 'click']
    for (const kind of kinds) document.addEventListener(kind, use, { capture: true, passive: true })
    document.addEventListener('scroll', still.scroll, { passive: true })
    document.addEventListener('visibilitychange', hide)

    return () => {
      for (const kind of kinds) document.removeEventListener(kind, use, { capture: true })
      document.removeEventListener('scroll', still.scroll)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  return { groups, rows }
}
