import { useEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { JUST_NOW } from '../moved.ts'
import { beginningAt, TRIPS, trips } from './trips.ts'

const NOW_AND_THEN = 60 * 1000

export interface Shopping {
  began_at: string | undefined
  isHinting: boolean
  start: () => void
  finish: () => void
  closeHint: () => void
}

export const useShopping = ({ live, copy, me }: Here, { list, items }: ShownList): Shopping => {
  const [, look] = useState(0)
  const turned_at = useRef(-Infinity)
  const touched_at = useRef(-Infinity)
  const trip = trips.on(list.id, me.id)
  const lookAgain = () => look((times) => times + 1)

  useEffect(() => {
    const hear = ({ key }: StorageEvent) => {
      if (key === TRIPS) lookAgain()
    }
    globalThis.addEventListener('storage', hear)
    document.addEventListener('visibilitychange', lookAgain)

    return () => {
      globalThis.removeEventListener('storage', hear)
      document.removeEventListener('visibilitychange', lookAgain)
    }
  }, [])

  useEffect(() => {
    if (trip === undefined) return undefined
    const touch = () => {
      if (performance.now() - touched_at.current < NOW_AND_THEN) return
      touched_at.current = performance.now()
      trips.touch(list.id, me.id)
      lookAgain()
    }
    const timer = setTimeout(lookAgain, trips.left(trip) + 1)
    const kinds = ['pointerdown', 'keydown'] as const
    for (const kind of kinds) document.addEventListener(kind, touch, { capture: true, passive: true })

    return () => {
      clearTimeout(timer)
      for (const kind of kinds) document.removeEventListener(kind, touch, { capture: true })
    }
  }, [trip?.began_at, trip?.touched_at])

  const turning = (turn: () => void) => () => {
    if (performance.now() - turned_at.current < JUST_NOW) return
    turned_at.current = performance.now()
    turn()
    lookAgain()
  }

  return {
    began_at: trip?.began_at,
    isHinting: trip !== undefined && !trips.isHinted(),
    start: turning(() => {
      trips.begin(list.id, me.id, beginningAt(Date.now() + copy.clock, items))
      void live.make({ operation: 'start_shopping', input: { list_id: list.id } })
    }),
    finish: turning(() => {
      trips.end(list.id)
      trips.hint()
      void live.make({ operation: 'stop_shopping', input: { list_id: list.id } })
    }),
    closeHint: () => {
      trips.hint()
      lookAgain()
    },
  }
}
