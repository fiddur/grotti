import { pageOf } from './same-page.ts'

export const JUST_NOW = 500

const FAR = 8

export interface Area {
  top: number
  left: number
  width: number
  height: number
}

export interface Spot extends Area {
  lies: 'in_page' | 'on_top' | 'beside'
  has_room: boolean
}

export interface Look {
  path: string
  spots: ReadonlyMap<string, Spot>
  cover: Area | undefined
  scrolled_before: number
  scrolled: number
  scrolled_itself: number
  is_by_person: boolean
}

const isOver = (one: Area, other: Area): boolean =>
  one.top < other.top + other.height &&
  other.top < one.top + one.height &&
  one.left < other.left + other.width &&
  other.left < one.left + one.width

export const createMoves = (now: () => number) => {
  const state: {
    path: string
    spots: Look['spots']
    cover: Area | undefined
    scrolled: number
    moved: Map<string, number>
    uncovered: { area: Area; at: number } | undefined
  } = { path: '', spots: new Map(), cover: undefined, scrolled: 0, moved: new Map(), uncovered: undefined }

  const hasTakenPlace = (spot: Spot, scrolled_by: number): boolean =>
    spot.has_room
      ? [...state.spots.values()].some(
          (was) => !was.has_room && isOver(spot, { ...was, top: was.top + scrolled_by }),
        )
      : state.spots.size > 0

  const hasMoved = (key: string, spot: Spot, seen: Look): boolean => {
    const was = state.spots.get(key)
    const scrolled_by = state.scrolled - seen.scrolled_before
    if (was === undefined) return seen.path === state.path && hasTakenPlace(spot, scrolled_by)
    const on_screen = spot.top - was.top
    const by_person = seen.scrolled - seen.scrolled_itself - state.scrolled
    const in_page = [on_screen + by_person, on_screen - scrolled_by]
    const far = { in_page, on_top: [on_screen], beside: [...in_page, on_screen] }[spot.lies]

    return far.every((one) => Math.abs(one) > FAR) || Math.abs(spot.left - was.left) > FAR
  }

  return {
    look: (seen: Look) => {
      const { path, spots, cover, scrolled } = seen
      if (pageOf(path) !== pageOf(state.path)) {
        state.moved.clear()
        state.uncovered = undefined
      } else {
        if (!seen.is_by_person) {
          for (const [key, spot] of spots) if (hasMoved(key, spot, seen)) state.moved.set(key, now())
        }
        if (state.cover !== undefined && (cover === undefined || cover.top > state.cover.top + FAR)) {
          state.uncovered = { area: state.cover, at: now() }
        }
      }
      Object.assign(state, { path, spots, cover, scrolled })
    },
    isJustMoved: (key: string, since: number): boolean =>
      (state.moved.get(key) ?? -Infinity) > since - JUST_NOW,
    isJustUncovered: (left: number, top: number, since: number): boolean =>
      state.uncovered !== undefined &&
      state.uncovered.at > since - JUST_NOW &&
      isOver(state.uncovered.area, { left, top, width: 1, height: 1 }),
  }
}

const NAMED = '[data-still]'
const ON_TOP = '.on-top > div'
const HELD = '.panel, .at-end, .add'

const liesOf = (element: Element): Spot['lies'] => {
  if (element.closest(ON_TOP) !== null) return 'on_top'

  return element.closest(HELD) === null ? 'in_page' : 'beside'
}

const areaOf = (element: Element): Area | undefined => {
  const { top, left, width, height } = element.getBoundingClientRect()

  return height === 0 ? undefined : { top, left, width, height }
}

const spotOf = (element: HTMLElement): [string, Spot][] => {
  const area = areaOf(element)
  if (area === undefined) return []
  const { still = '', room } = element.dataset

  return [[still, { ...area, lies: liesOf(element), has_room: room !== undefined }]]
}

export const ignoreTapsOnMoved = (root: Element): void => {
  const moves = createMoves(() => performance.now())
  const state = {
    scrolled: scrollY,
    scrolled_before: scrollY,
    scrolled_itself: 0,
    pressed_at: 0,
    is_looking: false,
    is_by_person: false,
  }

  const look = () => {
    const { scrolled_before, scrolled_itself, is_by_person } = state
    const on_top = root.querySelector(ON_TOP)
    state.is_looking = false
    state.is_by_person = false
    state.scrolled_itself = 0
    moves.look({
      path: location.pathname + location.search,
      spots: new Map([...root.querySelectorAll<HTMLElement>(NAMED)].flatMap(spotOf)),
      cover: on_top === null ? undefined : areaOf(on_top),
      scrolled_before,
      scrolled: scrollY,
      scrolled_itself,
      is_by_person,
    })
  }

  const lookSoon = () => {
    const { scrolled } = state
    state.scrolled_itself += scrollY - scrolled
    state.scrolled = scrollY
    if (state.is_looking) return
    state.is_looking = true
    state.scrolled_before = scrolled
    requestAnimationFrame(() => setTimeout(look))
  }

  new MutationObserver(lookSoon).observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  })

  document.addEventListener(
    'scroll',
    () => {
      state.scrolled = scrollY
    },
    { passive: true },
  )
  const lookAfterPerson = () => {
    state.is_by_person = true
    lookSoon()
  }
  window.addEventListener('resize', lookAfterPerson)
  window.addEventListener('input', lookAfterPerson, { capture: true, passive: true })
  window.addEventListener(
    'scroll',
    ({ target }) => {
      if (target !== document) lookAfterPerson()
    },
    { capture: true, passive: true },
  )
  window.addEventListener(
    'pointerdown',
    () => {
      state.pressed_at = performance.now()
    },
    { capture: true, passive: true },
  )

  const isMeantForOther = (target: Element, { clientX, clientY }: MouseEvent): boolean => {
    const named = target.closest<HTMLElement>(NAMED)
    const dialog = target.closest('dialog')
    const key = dialog === null || dialog.contains(named) ? named?.dataset['still'] : undefined
    if (key !== undefined && moves.isJustMoved(key, state.pressed_at)) return true

    return (
      dialog === null &&
      target.closest(ON_TOP) === null &&
      moves.isJustUncovered(clientX, clientY, state.pressed_at)
    )
  }

  window.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0 || !(event.target instanceof Element)) return
      if (state.is_looking) look()
      if (!isMeantForOther(event.target, event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    { capture: true },
  )
}
