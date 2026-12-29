import type { RefObject } from 'preact'

import { useLayoutEffect, useRef } from 'preact/hooks'

export interface Held {
  form: RefObject<HTMLFormElement>
  is_in_use: { current: boolean }
}

const pageOf = () => document.querySelector<HTMLElement>('.content')

const topIn = ({ form }: Held) =>
  form.current?.querySelector('[type=submit]')?.getBoundingClientRect().top ?? 0

const isInSight = ({ form }: Held): boolean => {
  const { top, bottom } = form.current?.getBoundingClientRect() ?? { top: 0, bottom: 0 }

  return bottom > 0 && top < innerHeight
}

const letGo = ({ form }: Held): void => {
  const page = pageOf()
  if (form.current !== null) form.current.style.marginTop = ''
  if (page !== null) page.style.minHeight = ''
}

export const useHeld = (): Held => {
  const { current: held } = useRef<Held>({ form: { current: null }, is_in_use: { current: false } })

  useLayoutEffect(() => {
    const note = ({ target }: Event) => {
      held.is_in_use.current = target instanceof Node && held.form.current?.contains(target) === true
    }
    const width = { now: innerWidth }
    const letGoWhenTurned = () => {
      if (innerWidth === width.now) return
      width.now = innerWidth
      letGo(held)
    }
    const uses = ['pointerdown', 'focusin', 'input']
    for (const use of uses) addEventListener(use, note, true)
    addEventListener('resize', letGoWhenTurned)

    return () => {
      for (const use of uses) removeEventListener(use, note, true)
      removeEventListener('resize', letGoWhenTurned)
      letGo(held)
    }
  }, [])

  return held
}

export const useSamePlace = (held: Held): void => {
  const is_held = held.is_in_use.current && isInSight(held)
  const before = topIn(held)
  const movedBy = () => Math.round(topIn(held) - before)

  useLayoutEffect(() => {
    const page = pageOf()
    if (!is_held || held.form.current === null || page === null) return
    letGo(held)
    scrollBy(0, movedBy())
    const missing = movedBy()
    if (missing > 0) {
      page.style.minHeight = `${page.offsetHeight + missing}px`
      scrollBy(0, missing)
    } else if (missing < 0) {
      held.form.current.style.marginTop = `${-missing}px`
    }
  })
}
