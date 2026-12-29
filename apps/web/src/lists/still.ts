import type { Lang } from '@grotti/shared'
import type { RefObject } from 'preact'

import { hasId } from '@grotti/shared'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { PlacedGroup } from './places.ts'

import { groupsOf } from './groups.ts'
import { inTheirPlaces, isMoved, isSame, leavingFor, placed } from './places.ts'

export const STILL = 4000

const ELSEWHERE = 1000

export const createStill = (now: () => number) => {
  const state: {
    places: PlacedGroup[] | undefined
    landed: readonly string[]
    began_at: string | undefined
    until: number
    free_until: number
    is_due: boolean
  } = {
    places: undefined,
    landed: [],
    began_at: undefined,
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
      began_at?: string,
    ): {
      groups: PlacedGroup[]
      leaving: ReadonlySet<string>
      has_moved: boolean
      has_landed: boolean
      has_turned: boolean
    } => {
      const next = placed(groupsOf(shown, lang, landed, began_at))
      const { places } = state
      const there = landed.filter(
        (id) => state.landed.includes(id) || shown.items.some((item) => hasId(item, id)),
      )
      const has_landed = there.some((id) => !state.landed.includes(id))
      const is_done = there.length === 0 && state.landed.length > 0
      const has_turned = places !== undefined && began_at !== state.began_at
      if (has_landed || is_done || has_turned) {
        state.until = 0
        state.is_due = true
      }
      state.landed = there
      state.began_at = began_at
      if (places !== undefined && now() >= state.until && !isFree() && isMoved(places, next)) {
        state.until = now() + STILL
      }
      const isHeld = places !== undefined && now() < state.until
      const groups = isHeld ? inTheirPlaces(places, shown) : next
      state.is_due = false
      state.places = groups

      return {
        groups,
        leaving: leavingFor(groups, next),
        has_moved: places !== undefined && !isSame(places, groups),
        has_landed,
        has_turned,
      }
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
  left: number
  width: number
  height: number
}

const ROWS = '.all-rows'

const spotsIn = (page: HTMLElement | null): Spot[] =>
  [...(page?.querySelectorAll<HTMLElement>(`${ROWS} .thing`) ?? [])].map((row) => {
    const { top, left, width, height } = row.getBoundingClientRect()

    return { key: row.dataset['still'] ?? '', top, left, width, height }
  })

const isInRows = (page: HTMLElement | null, target: EventTarget | null): boolean =>
  target instanceof Element && page?.contains(target) === true && target.closest(ROWS) !== null

const parts = ['.open-it', '.next-time'] as const

const focusedIn = (page: HTMLElement | null): string | undefined => {
  const { activeElement } = document
  const row = isInRows(page, activeElement) ? activeElement?.closest('.thing') : undefined
  if (row === undefined || row === null) return undefined

  return `#${row.id} ${parts.find((part) => activeElement?.matches(part)) ?? '.tick-off'}`
}

interface Point {
  x: number
  y: number
}

const farFrom =
  ({ x, y }: Point) =>
  ({ top, left, width }: Spot): number =>
    Math.abs(top - y) + (x >= left && x <= left + width ? 0 : innerHeight)

const LEAVING = 'leaving'

const showTimeLeft = (page: HTMLElement | null, left: number) => {
  for (const cue of page?.getAnimations({ subtree: true }) ?? []) {
    if (cue instanceof CSSAnimation && cue.animationName === LEAVING) cue.currentTime = STILL - left
  }
}

const inSight = ({ top, height }: Spot): boolean => height > 0 && top + height > 0 && top < innerHeight

export const useStill = (
  shown: ShownList,
  lang: Lang,
  landed: readonly string[],
  began_at: string | undefined,
): {
  groups: PlacedGroup[]
  leaving: ReadonlySet<string>
  page: RefObject<HTMLDivElement>
  settle: () => void
} => {
  const [still] = useState(() => createStill(() => performance.now()))
  const [, look] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  const touched_at = useRef<Point>()
  const { groups, leaving, has_moved, has_landed, has_turned } = still.show(shown, lang, landed, began_at)
  const isLeaving = useRef(false)
  isLeaving.current = leaving.size > 0
  const isKept = has_moved && !has_landed && !has_turned
  const before = isKept ? spotsIn(page.current).filter(inSight) : []

  const focused = has_moved ? focusedIn(page.current) : undefined

  useLayoutEffect(() => {
    if (focused !== undefined && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true })
    }
    if (before.length === 0) return
    const { current: at } = touched_at
    const after = new Map(spotsIn(page.current).map(({ key, top }) => [key, top]))
    const far = at === undefined ? () => 0 : farFrom(at)
    const nearest = before.toSorted((one, other) => far(one) - far(other))
    const kept = nearest.find(({ key }) => after.has(key))
    if (kept !== undefined) scrollBy(0, (after.get(kept.key) ?? kept.top) - kept.top)
  })

  const tellTimeLeft = () => {
    if (isLeaving.current) showTimeLeft(page.current, still.left())
  }
  useLayoutEffect(tellTimeLeft)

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
      if (!isInRows(page.current, event.target)) {
        if (event.type === 'click' || event.type === 'keydown') setTimeout(leave)

        return
      }
      if (event instanceof PointerEvent) touched_at.current = { x: event.clientX, y: event.clientY }
      still.touch()
      tellTimeLeft()
    }
    const scroll = () => {
      still.scroll()
      tellTimeLeft()
    }
    const hide = () => {
      if (document.visibilityState === 'hidden') leave()
    }
    const kinds = ['pointerdown', 'pointermove', 'keydown', 'click']
    for (const kind of kinds) document.addEventListener(kind, use, { capture: true, passive: true })
    document.addEventListener('scroll', scroll, { passive: true })
    document.addEventListener('visibilitychange', hide)

    return () => {
      for (const kind of kinds) document.removeEventListener(kind, use, { capture: true })
      document.removeEventListener('scroll', scroll)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  return {
    groups,
    leaving,
    page,
    settle: () => {
      still.settle()
      look((times) => times + 1)
    },
  }
}
