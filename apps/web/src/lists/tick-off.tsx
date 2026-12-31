import { useEffect, useRef, useState } from 'preact/hooks'

import { Icon } from '../icons.tsx'
import { JUST_NOW } from '../moved.ts'
import { isPhone } from './size.ts'
import { createTurns } from './turns.ts'

const LONG = 550

const FAR = 10

interface Holding {
  timer: number
  x: number
  y: number
}

const what_follows = ['mousedown', 'click', 'contextmenu'] as const

const ignoreRelease = () => {
  const ignore = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const stop = () =>
    setTimeout(() => {
      for (const kind of what_follows) window.removeEventListener(kind, ignore, { capture: true })
    }, JUST_NOW)
  for (const kind of what_follows) window.addEventListener(kind, ignore, { capture: true })
  window.addEventListener('pointerup', stop, { capture: true, once: true })
  window.addEventListener('pointercancel', stop, { capture: true, once: true })
}

const useHold = (onHold: () => void) => {
  const holding = useRef<Holding>()
  const was_held = useRef(false)

  const letGo = () => {
    clearTimeout(holding.current?.timer)
    holding.current = undefined
  }

  useEffect(() => letGo, [])

  return {
    wasHeld: () => {
      const { current: was } = was_held
      was_held.current = false

      return was
    },
    isHeld: () => was_held.current || holding.current !== undefined,
    press: ({ pointerType, clientX, clientY, isPrimary }: PointerEvent) => {
      letGo()
      was_held.current = false
      if (!isPrimary || (pointerType === 'mouse' && !isPhone())) return
      const timer = window.setTimeout(() => {
        was_held.current = true
        ignoreRelease()
        onHold()
      }, LONG)
      holding.current = { timer, x: clientX, y: clientY }
    },
    move: ({ clientX, clientY }: PointerEvent) => {
      const { current: from } = holding
      if (from !== undefined && Math.hypot(clientX - from.x, clientY - from.y) > FAR) letGo()
    },
    letGo,
  }
}

export const Select = ({ name, isOn, onTurn }: { name: string; isOn: boolean; onTurn: () => void }) => (
  <button
    type="button"
    class="tick-off selects"
    role="checkbox"
    aria-checked={isOn}
    aria-label={name}
    onClick={onTurn}
  >
    <span>{isOn ? <Icon name="tick" /> : null}</span>
  </button>
)

export const TickOff = ({
  name,
  isOn,
  onTurn,
  onHold,
}: {
  name: string
  isOn: boolean
  onTurn: () => void
  onHold: () => void
}) => {
  const [turns] = useState(() => createTurns(() => performance.now()))
  const hold = useHold(onHold)
  turns.shows(isOn)

  return (
    <button
      type="button"
      class="tick-off"
      role="checkbox"
      aria-checked={isOn}
      aria-label={name}
      onPointerDown={(event) => {
        turns.press()
        hold.press(event)
      }}
      onPointerMove={hold.move}
      onPointerUp={() => {
        turns.release()
        hold.letGo()
      }}
      onPointerCancel={hold.letGo}
      onPointerLeave={hold.letGo}
      onContextMenu={(event) => {
        if (hold.isHeld()) event.preventDefault()
      }}
      onClick={() => {
        if (!hold.wasHeld() && turns.mayTurn()) onTurn()
      }}
    >
      <span>{isOn ? <Icon name="tick" /> : null}</span>
    </button>
  )
}
