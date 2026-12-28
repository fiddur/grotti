import type { RefObject } from 'preact'

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import { STILL } from './still.ts'

const signsOfUse = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const

export const useLanding = (
  isAdding: boolean,
  isAtList: boolean,
  isPhone: () => boolean,
): { landed: readonly string[]; land: (id: string) => void; adding: RefObject<HTMLElement> } => {
  const [landed, setLanded] = useState<readonly string[]>([])
  const adding = useRef<HTMLElement>(null)
  const was_adding = useRef(isAdding)

  useLayoutEffect(() => {
    if (was_adding.current && isAtList) setLanded([])
    if (isAdding || isAtList) was_adding.current = isAdding
  }, [isAdding, isAtList])

  useEffect(() => {
    if (landed.length === 0 || (!isAtList && isPhone())) return undefined
    const timer = { id: 0 }
    const settle = () => {
      if (adding.current?.contains(document.activeElement) === true) wait()
      else setLanded([])
    }
    const wait = () => {
      clearTimeout(timer.id)
      timer.id = window.setTimeout(settle, STILL)
    }
    for (const kind of signsOfUse) document.addEventListener(kind, wait, { capture: true, passive: true })
    wait()

    return () => {
      clearTimeout(timer.id)
      for (const kind of signsOfUse) document.removeEventListener(kind, wait, { capture: true })
    }
  }, [landed, isAtList])

  const land = (id: string) => setLanded((before) => [id, ...before])

  return { landed, land, adding }
}
