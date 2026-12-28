export const JUST_NOW = 500

const FAR = 8

export interface Spot {
  top: number
  left: number
}

type Spots = ReadonlyMap<string, Spot>

export const createMoves = (now: () => number) => {
  const state: { path: string; spots: Spots; scrolled: number; moved: Map<string, number> } = {
    path: '',
    spots: new Map(),
    scrolled: 0,
    moved: new Map(),
  }

  const hasMoved = (key: string, { top, left }: Spot, scrolled_before: number, scrolled: number): boolean => {
    const was = state.spots.get(key)
    if (was === undefined) return state.spots.size > 0
    const on_page = top + scrolled - (was.top + state.scrolled)
    const on_screen = top - (was.top + state.scrolled - scrolled_before)
    const has_shifted = [on_page, on_screen, top - was.top].every((far) => Math.abs(far) > FAR)

    return has_shifted || Math.abs(left - was.left) > FAR
  }

  return {
    look: (path: string, spots: Spots, scrolled_before: number, scrolled: number) => {
      if (path === state.path) {
        for (const [key, spot] of spots) {
          if (hasMoved(key, spot, scrolled_before, scrolled)) state.moved.set(key, now())
        }
      } else state.moved.clear()
      Object.assign(state, { path, spots, scrolled })
    },
    isJustMoved: (key: string, since: number): boolean =>
      (state.moved.get(key) ?? -Infinity) > since - JUST_NOW,
  }
}

const NAMED = '[data-still]'

export const ignoreTapsOnMoved = (root: Element): void => {
  const moves = createMoves(() => performance.now())
  const state = { scrolled: scrollY, scrolled_before: scrollY, pressed_at: 0, is_looking: false }

  const look = () => {
    state.is_looking = false
    const spots = new Map(
      [...root.querySelectorAll<HTMLElement>(NAMED)].flatMap((element) => {
        const { top, left, height } = element.getBoundingClientRect()

        return height === 0 ? [] : [[element.dataset['still'] ?? '', { top, left }] as const]
      }),
    )
    moves.look(location.pathname + location.search, spots, state.scrolled_before, scrollY)
  }

  new MutationObserver(() => {
    if (state.is_looking) return
    state.is_looking = true
    state.scrolled_before = state.scrolled
    requestAnimationFrame(() => setTimeout(look))
  }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true })

  document.addEventListener(
    'scroll',
    () => {
      state.scrolled = scrollY
    },
    { passive: true },
  )
  window.addEventListener(
    'pointerdown',
    () => {
      state.pressed_at = performance.now()
    },
    { capture: true, passive: true },
  )
  window.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0 || !(event.target instanceof Element)) return
      const key = event.target.closest<HTMLElement>(NAMED)?.dataset['still']
      if (key === undefined || !moves.isJustMoved(key, state.pressed_at)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    { capture: true },
  )
}
